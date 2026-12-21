import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import { TransferRequest } from 'src/entities/TransferRequest.entity';
import { Subscription } from 'src/entities/Subscription.entity';
import { Payment } from 'src/entities/Payment.entity';
import { Group } from 'src/entities/Group.entity';
import { User } from 'src/entities/User.entity';
import {
  buildTransferConfirmedMail,
  buildTransferRefundedMail,
  buildTransferRejectedMail,
  buildTransferRequestedNotice,
  MailService,
} from '../mail/mail.service';
import { PERMANENT_COMP_END } from '../plan/plan.constants';
import { AppSetting } from 'src/entities/AppSetting.entity';
import { MONETIZATION_STARTED_KEY } from '../admin/admin.constants';
import { getPrice } from './subscription.config';
import { addBillingPeriod, subtractBillingPeriod } from './subscription.util';
import {
  ACTIVE_STATUSES,
  BillingCycle,
  SubscriptionStatus,
} from './subscription.constants';
import {
  getSupportUrl,
  getTransferAccount,
  getTransferNotifyEmail,
  TransferAccount,
  transferCode,
} from './transfer.config';

const EMAIL_LIKE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DAY_MS = 24 * 60 * 60 * 1000;

// 환불 정책: 입금 확인일로부터 이 기간 안에는 전액, 이후는 남은 기간만큼.
export const FULL_REFUND_DAYS = 7;

export type RefundProMode = 'deduct' | 'now' | 'keep';

export interface TransferRequestView {
  id: number;
  code: string;
  billingCycle: BillingCycle;
  amount: number;
  status: TransferRequest['status'];
  createdAt: Date;
}

export interface TransferInfoResponse {
  // 계좌 설정이 없으면 false — 프론트는 기존 카드 결제 흐름을 쓴다.
  enabled: boolean;
  account: TransferAccount | null;
  supportUrl: string | null;
  pending: TransferRequestView | null;
}

export interface AdminTransferRow extends TransferRequestView {
  groupId: number;
  groupName: string;
  manual: boolean;
  confirmedAt: Date | null;
  periodEnd: Date | null;
  refundAmount: number | null;
  refundedAt: Date | null;
  note: string | null;
  // 확인된 건의 정책상 환불 제안액 (환불 버튼의 기본값)
  suggestedRefund: number | null;
}

const toView = (r: TransferRequest): TransferRequestView => ({
  id: r.id,
  code: transferCode(r.id),
  billingCycle: r.billingCycle,
  amount: r.amount,
  status: r.status,
  createdAt: r.createdAt,
});

// 입금 확인 시 새 기간의 시작점. 돈을 낸 팀이 남은 기간을 잃지 않게 한다:
// - 계좌이체 기간이 남아 있으면 그 끝에 이어 붙인다(미리 연장).
// - 무료 프로가 남아 있으면 그 끝에 이어 붙인다. 단 무기한 comp는 이어 붙일 끝이 없으니 지금부터.
// - 그 외(없음·이미 지남)는 지금부터.
export function transferPeriodBase(
  active: Pick<Subscription, 'kind' | 'currentPeriodEnd'> | null,
  now: Date,
): Date {
  if (!active) return now;
  const end = active.currentPeriodEnd;
  if (end <= now) return now;
  if (active.kind === 'comp' && end >= PERMANENT_COMP_END) return now;
  return end;
}

// 정책상 환불 제안액. 확인 후 7일 안이면 전액, 이후는 이 입금이 덮는 기간 중 남은 비율만큼
// (10원 단위 내림). 기간이 아직 시작 전(미리 연장분)이면 남은 비율이 1이라 전액이다.
export function suggestRefundAmount(
  r: Pick<
    TransferRequest,
    'amount' | 'billingCycle' | 'confirmedAt' | 'periodEnd'
  >,
  now: Date,
): number {
  if (!r.confirmedAt || !r.periodEnd) return r.amount;
  if (now.getTime() - r.confirmedAt.getTime() <= FULL_REFUND_DAYS * DAY_MS) {
    return r.amount;
  }
  const start = subtractBillingPeriod(r.periodEnd, r.billingCycle);
  const total = r.periodEnd.getTime() - start.getTime();
  const remaining =
    r.periodEnd.getTime() - Math.max(now.getTime(), start.getTime());
  if (remaining <= 0 || total <= 0) return 0;
  return Math.floor((r.amount * remaining) / total / 10) * 10;
}

// 환불로 줄어든 프로 만료일. 돌려준 돈의 비율만큼 이 입금이 덮던 기간을 뺀다
// (전액 환불 = 그 입금분 기간 전체 차감). 결과가 now 이전이면 null(즉시 종료).
export function deductedPeriodEnd(
  currentEnd: Date,
  r: Pick<TransferRequest, 'amount' | 'billingCycle' | 'periodEnd'>,
  refundAmount: number,
  now: Date,
): Date | null {
  if (!r.periodEnd || r.amount <= 0) return currentEnd;
  const start = subtractBillingPeriod(r.periodEnd, r.billingCycle);
  const deductMs =
    ((r.periodEnd.getTime() - start.getTime()) * refundAmount) / r.amount;
  const next = new Date(currentEnd.getTime() - deductMs);
  return next <= now ? null : next;
}

@Injectable()
export class TransferService {
  private readonly logger = new Logger(TransferService.name);

  constructor(
    @InjectRepository(TransferRequest)
    private readonly transferRepo: Repository<TransferRequest>,
    @InjectRepository(Group)
    private readonly groupRepo: Repository<Group>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    private readonly mailService: MailService,
    private readonly dataSource: DataSource,
  ) {}

  private findPending(groupId: number): Promise<TransferRequest | null> {
    return this.transferRepo.findOne({
      where: { group: { id: groupId }, status: 'pending' },
    });
  }

  // 유료화 시작 전에는 사용자에게 결제(입금 신청) 경로를 전혀 열지 않는다.
  private async isMonetizationStarted(): Promise<boolean> {
    return !!(await this.dataSource
      .getRepository(AppSetting)
      .findOne({ where: { key: MONETIZATION_STARTED_KEY } }));
  }

  async getInfo(groupId: number): Promise<TransferInfoResponse> {
    const account = getTransferAccount();
    const started = await this.isMonetizationStarted();
    const pending = started ? await this.findPending(groupId) : null;
    return {
      enabled: !!account && started,
      account: started ? account : null,
      supportUrl: getSupportUrl(),
      pending: pending ? toView(pending) : null,
    };
  }

  async request(
    groupId: number,
    userId: number | null,
    billingCycle: BillingCycle,
  ): Promise<TransferRequestView> {
    if (!getTransferAccount() || !(await this.isMonetizationStarted())) {
      throw new BadRequestException('지금은 계좌이체 신청을 받지 않습니다.');
    }
    const group = await this.groupRepo.findOne({
      where: { id: groupId, isDeleted: false },
    });
    if (!group) throw new NotFoundException('그룹을 찾을 수 없습니다.');

    // 카드 자동결제 중인 팀은 이중 결제가 되므로 막는다.
    const paid = await this.dataSource.getRepository(Subscription).count({
      where: {
        group: { id: groupId },
        status: In(ACTIVE_STATUSES),
        kind: 'paid',
      },
    });
    if (paid > 0) {
      throw new ConflictException('이미 카드 자동결제로 구독 중입니다.');
    }
    if (await this.findPending(groupId)) {
      throw new ConflictException(
        '이미 확인을 기다리는 신청이 있어요. 신청을 취소한 뒤 다시 신청해 주세요.',
      );
    }

    let saved: TransferRequest;
    try {
      saved = await this.transferRepo.save(
        this.transferRepo.create({
          group: { id: groupId } as Group,
          requestedBy: userId,
          billingCycle,
          amount: getPrice(billingCycle),
          status: 'pending',
        }),
      );
    } catch (error) {
      // 동시 신청이 선체크를 통과한 경우 — 부분 유니크 인덱스가 막는다.
      if ((error as { code?: string } | null)?.code === '23505') {
        throw new ConflictException('이미 확인을 기다리는 신청이 있어요.');
      }
      throw error;
    }

    const notifyTo = getTransferNotifyEmail();
    if (notifyTo) {
      try {
        await this.mailService.sendMail(
          notifyTo,
          buildTransferRequestedNotice({
            code: transferCode(saved.id),
            groupName: group.name,
            billingCycle,
            amount: saved.amount,
          }),
        );
      } catch (error) {
        // 알림 실패로 신청을 실패시키지 않는다 — 관리자 화면 목록에는 남아 있다.
        this.logger.error(
          `입금 신청 ${saved.id} 운영자 알림 실패`,
          error instanceof Error ? error.stack : String(error),
        );
      }
    }
    return toView(saved);
  }

  async cancel(groupId: number, id: number): Promise<{ canceled: true }> {
    const result = await this.transferRepo
      .createQueryBuilder()
      .update(TransferRequest)
      .set({ status: 'canceled' })
      .where('id = :id AND "groupId" = :groupId AND status = :pending', {
        id,
        groupId,
        pending: 'pending',
      })
      .execute();
    if (!result.affected) {
      throw new NotFoundException('취소할 수 있는 신청이 없습니다.');
    }
    return { canceled: true };
  }

  private toAdminRow(r: TransferRequest, now: Date): AdminTransferRow {
    return {
      ...toView(r),
      groupId: r.group?.id,
      groupName: r.group?.name ?? '(삭제된 그룹)',
      manual: r.manual ?? false,
      confirmedAt: r.confirmedAt,
      periodEnd: r.periodEnd,
      refundAmount: r.refundAmount ?? null,
      refundedAt: r.refundedAt ?? null,
      note: r.note,
      suggestedRefund:
        r.status === 'confirmed' ? suggestRefundAmount(r, now) : null,
    };
  }

  // scope=recent: 대기 전부 + 최근 처리 30건 (관리 화면)
  // scope=all: 전체 (CSV 내보내기·장부용, 최신순 최대 5000건)
  async adminList(
    scope: 'recent' | 'all' = 'recent',
    now: Date = new Date(),
  ): Promise<AdminTransferRow[]> {
    if (scope === 'all') {
      const rows = await this.transferRepo.find({
        relations: ['group'],
        order: { id: 'DESC' },
        take: 5000,
      });
      return rows.map((r) => this.toAdminRow(r, now));
    }
    const pending = await this.transferRepo.find({
      where: { status: 'pending' },
      relations: ['group'],
      order: { id: 'ASC' },
    });
    const recent = await this.transferRepo.find({
      where: { status: In(['confirmed', 'canceled', 'refunded']) },
      relations: ['group'],
      order: { id: 'DESC' },
      take: 30,
    });
    return [...pending, ...recent].map((r) => this.toAdminRow(r, now));
  }

  // 그룹 상세 화면용: 이 그룹의 신청 이력 전부
  async adminListForGroup(
    groupId: number,
    now: Date = new Date(),
  ): Promise<AdminTransferRow[]> {
    const rows = await this.transferRepo.find({
      where: { group: { id: groupId } },
      relations: ['group'],
      order: { id: 'DESC' },
    });
    return rows.map((r) => this.toAdminRow(r, now));
  }

  // 확인된 입금을 구독에 반영한다: 기간 부여(이어 붙이기) + 결제 내역 기록.
  // 호출자가 신청을 confirmed로 만든 같은 트랜잭션 안에서 부른다.
  private async applyConfirmed(
    manager: EntityManager,
    request: TransferRequest,
    groupId: number,
    adminUserId: number,
    now: Date,
  ): Promise<Date> {
    const subRepo = manager.getRepository(Subscription);
    const active = await subRepo.findOne({
      where: { group: { id: groupId }, status: In(ACTIVE_STATUSES) },
      order: { id: 'DESC' },
    });
    if (active?.kind === 'paid') {
      throw new ConflictException(
        '카드 자동결제 중인 그룹입니다. 입금은 환불해 주세요.',
      );
    }

    const base = transferPeriodBase(active, now);
    const periodEnd = addBillingPeriod(base, request.billingCycle);

    let subscription: Subscription;
    if (active?.kind === 'transfer') {
      // 미리 연장 — 같은 구독 행의 끝을 늘리고 만료 리마인드를 다시 받게 한다.
      await subRepo.update(active.id, {
        currentPeriodEnd: periodEnd,
        billingCycle: request.billingCycle,
        reminderSentAt: null,
      });
      subscription = active;
    } else {
      // 무료 프로가 있으면 종료(부분 유니크 인덱스 — 그룹당 유효 구독 1개).
      if (active) {
        await subRepo.update(active.id, {
          status: 'canceled' as SubscriptionStatus,
        });
      }
      subscription = await subRepo.save({
        group: { id: groupId } as Group,
        kind: 'transfer',
        billingCycle: request.billingCycle,
        status: 'active' as SubscriptionStatus,
        currentPeriodStart: now,
        currentPeriodEnd: periodEnd,
        cancelAtPeriodEnd: true,
        billingKey: null as unknown as string,
        grantedBy: adminUserId,
        note: `계좌이체 ${transferCode(request.id)}`,
      });
    }

    await manager.getRepository(Payment).save({
      subscription: { id: subscription.id } as Subscription,
      group: { id: groupId } as Group,
      user: request.requestedBy ? ({ id: request.requestedBy } as User) : null,
      amount: request.amount,
      orderId: `transfer_${request.id}`,
      status: 'success',
      paidAt: now,
    } as Partial<Payment>);

    await manager
      .getRepository(TransferRequest)
      .update(request.id, { periodEnd });
    return periodEnd;
  }

  // 관리자 입금 확인: 신청 확정 + 기간 부여 + 결제 내역 기록을 한 트랜잭션으로.
  // 신청 상태를 조건부 UPDATE로 먼저 바꿔, 버튼 두 번 클릭에도 기간이 두 번 붙지 않게 한다.
  async adminConfirm(
    id: number,
    adminUserId: number,
    now: Date = new Date(),
  ): Promise<{ periodEnd: Date }> {
    const { request, periodEnd } = await this.dataSource.transaction(
      async (manager) => {
        const claimed = await manager
          .createQueryBuilder()
          .update(TransferRequest)
          .set({
            status: 'confirmed',
            confirmedAt: now,
            confirmedBy: adminUserId,
          })
          .where('id = :id AND status = :pending', { id, pending: 'pending' })
          .execute();
        if (!claimed.affected) {
          throw new ConflictException('이미 처리됐거나 없는 신청입니다.');
        }
        const request = await manager.getRepository(TransferRequest).findOne({
          where: { id },
          relations: ['group'],
        });
        if (!request?.group) {
          throw new NotFoundException('신청한 그룹을 찾을 수 없습니다.');
        }
        const periodEnd = await this.applyConfirmed(
          manager,
          request,
          request.group.id,
          adminUserId,
          now,
        );
        return { request, periodEnd };
      },
    );

    await this.notifyConfirmed(request, periodEnd, now);
    return { periodEnd };
  }

  // 신청 없이 들어온 입금을 관리자가 직접 등록하고 곧바로 확인 처리한다.
  // amount를 비우면 현재 가격. 다른 금액(할인·단체 협의 등)이면 직접 적는다.
  async adminRegisterManual(
    groupId: number,
    billingCycle: BillingCycle,
    amount: number | null,
    note: string | null,
    adminUserId: number,
    now: Date = new Date(),
  ): Promise<{ id: number; code: string; periodEnd: Date }> {
    const group = await this.groupRepo.findOne({
      where: { id: groupId, isDeleted: false },
    });
    if (!group) throw new NotFoundException('그룹을 찾을 수 없습니다.');

    const { request, periodEnd } = await this.dataSource.transaction(
      async (manager) => {
        const repo = manager.getRepository(TransferRequest);
        const request = await repo.save(
          repo.create({
            group: { id: groupId } as Group,
            requestedBy: null,
            billingCycle,
            amount: amount ?? getPrice(billingCycle),
            status: 'confirmed',
            confirmedAt: now,
            confirmedBy: adminUserId,
            manual: true,
            note: note?.trim() ? note.trim() : null,
          }),
        );
        request.group = group;
        const periodEnd = await this.applyConfirmed(
          manager,
          request,
          groupId,
          adminUserId,
          now,
        );
        return { request, periodEnd };
      },
    );

    await this.notifyConfirmed(request, periodEnd, now);
    return { id: request.id, code: transferCode(request.id), periodEnd };
  }

  async adminReject(
    id: number,
    note: string | null,
  ): Promise<{ canceled: true }> {
    const reason = note?.trim() ? note.trim() : null;
    const result = await this.transferRepo
      .createQueryBuilder()
      .update(TransferRequest)
      .set({ status: 'canceled', note: reason })
      .where('id = :id AND status = :pending', { id, pending: 'pending' })
      .execute();
    if (!result.affected) {
      throw new ConflictException('이미 처리됐거나 없는 신청입니다.');
    }
    const request = await this.transferRepo.findOne({
      where: { id },
      relations: ['group'],
    });
    if (request?.group) {
      await this.mailGroup(
        request.group.id,
        buildTransferRejectedMail({ code: transferCode(id), reason }),
        `입금 신청 ${id} 반려 메일`,
      );
    }
    return { canceled: true };
  }

  // 환불 기록: 운영자가 실제 송금을 마친 뒤 누른다(이 API는 돈을 보내지 않는다).
  // mode — deduct: 돌려준 비율만큼 이 입금분 기간을 차감(기본), now: 프로 즉시 종료, keep: 기간 유지.
  // 신청 상태를 조건부 UPDATE로 바꿔 중복 환불 기록을 막는다.
  async adminRefund(
    id: number,
    refundAmount: number,
    mode: RefundProMode,
    note: string | null,
    now: Date = new Date(),
  ): Promise<{ refundAmount: number; proEnd: Date | null }> {
    const { request, proEnd } = await this.dataSource.transaction(
      async (manager) => {
        const repo = manager.getRepository(TransferRequest);
        const request = await repo.findOne({
          where: { id },
          relations: ['group'],
        });
        if (!request || request.status !== 'confirmed') {
          throw new ConflictException(
            '입금 확인된 건만 환불할 수 있습니다(이미 환불했거나 없는 신청).',
          );
        }
        if (refundAmount <= 0 || refundAmount > request.amount) {
          throw new BadRequestException(
            `환불 금액은 1원 이상 ${request.amount.toLocaleString('ko-KR')}원 이하여야 합니다.`,
          );
        }
        const claimed = await manager
          .createQueryBuilder()
          .update(TransferRequest)
          .set({
            status: 'refunded',
            refundAmount,
            refundedAt: now,
            note: note?.trim() ? note.trim() : request.note,
          })
          .where('id = :id AND status = :confirmed', {
            id,
            confirmed: 'confirmed',
          })
          .execute();
        if (!claimed.affected) {
          throw new ConflictException('이미 환불 처리된 신청입니다.');
        }

        await manager
          .getRepository(Payment)
          .update(
            { orderId: `transfer_${id}` },
            { refundedAmount: refundAmount, refundedAt: now },
          );

        // 프로 기간 조정 — 지금 유효한 계좌이체 구독에만 적용한다
        // (이미 끝났거나 다른 종류로 바뀌었으면 건드릴 것이 없다).
        const subRepo = manager.getRepository(Subscription);
        const active = request.group
          ? await subRepo.findOne({
              where: {
                group: { id: request.group.id },
                status: In(ACTIVE_STATUSES),
              },
              order: { id: 'DESC' },
            })
          : null;
        let proEnd: Date | null = active?.currentPeriodEnd ?? null;
        if (active?.kind === 'transfer' && mode !== 'keep') {
          const nextEnd =
            mode === 'now'
              ? null
              : deductedPeriodEnd(
                  active.currentPeriodEnd,
                  request,
                  refundAmount,
                  now,
                );
          if (nextEnd) {
            await subRepo.update(active.id, {
              currentPeriodEnd: nextEnd,
              reminderSentAt: null,
            });
          } else {
            await subRepo.update(active.id, {
              status: 'canceled' as SubscriptionStatus,
              currentPeriodEnd: now,
            });
          }
          proEnd = nextEnd;
        }
        return { request, proEnd };
      },
    );

    if (request.group) {
      await this.mailGroup(
        request.group.id,
        buildTransferRefundedMail({
          code: transferCode(id),
          refundAmount,
          proEnd,
        }),
        `환불 ${id} 안내 메일`,
      );
    }
    return { refundAmount, proEnd };
  }

  private async notifyConfirmed(
    request: TransferRequest,
    periodEnd: Date,
    confirmedAt: Date,
  ): Promise<void> {
    // 확인 메일은 영수증 역할 — 실패해도 확인 자체는 되돌리지 않는다(앱 결제 내역에 남아 있다).
    await this.mailGroup(
      request.group.id,
      buildTransferConfirmedMail({
        code: transferCode(request.id),
        billingCycle: request.billingCycle,
        amount: request.amount,
        confirmedAt,
        periodEnd,
      }),
      `입금 확인 ${request.id} 메일`,
    );
  }

  // 그룹 사용자 중 이메일이 있는 사람 전원에게 보낸다(레거시 아이디 제외). 실패는 로그만.
  private async mailGroup(
    groupId: number,
    mail: { subject: string; body: string },
    label: string,
  ): Promise<void> {
    const users = await this.userRepo.find({
      where: { groupId },
      select: { id: true, email: true },
    });
    const recipients = users
      .map((u) => u.email)
      .filter((e): e is string => typeof e === 'string' && EMAIL_LIKE.test(e));
    for (const to of recipients) {
      try {
        await this.mailService.sendMail(to, mail);
      } catch (error) {
        this.logger.error(
          `${label} 발송 실패`,
          error instanceof Error ? error.stack : String(error),
        );
      }
    }
  }
}
