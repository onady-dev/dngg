import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  DataSource,
  EntityManager,
  In,
  LessThanOrEqual,
  Repository,
} from 'typeorm';
import { randomUUID } from 'crypto';
import { Subscription } from 'src/entities/Subscription.entity';
import { Payment } from 'src/entities/Payment.entity';
import { Group } from 'src/entities/Group.entity';
import { TossBillingClient } from './toss-billing.client';
import { getPrice } from './subscription.config';
import { getFreeWindowDays } from '../plan/plan.config';
import { PERMANENT_COMP_END, TRIAL_COMP_DAYS } from '../plan/plan.constants';
import { addBillingPeriod, computeGraceEnd } from './subscription.util';
import {
  ACTIVE_STATUSES,
  BillingCycle,
  NON_BILLING_KINDS,
  SubscriptionKind,
  SubscriptionStatus,
} from './subscription.constants';
import { BillingKeyRequestDto } from './subscription.request.dto';
import { AppSetting } from 'src/entities/AppSetting.entity';
import { MONETIZATION_STARTED_KEY } from '../admin/admin.constants';

export interface SubscriptionStatusResponse {
  subscribed: boolean;
  status: SubscriptionStatus | 'none';
  billingCycle: BillingCycle | null;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  // 유효 구독의 종류. comp = 결제 없는 무료 프로(창립 그룹·신규 체험).
  kind: SubscriptionKind | null;
  // 요청자 그룹의 플랜. 유료화 미시작이면 전원 'pro'.
  // 주의: 다른 그룹 화면(랭킹 등)의 잠금 판단에는 쓰지 말 것 — 각 조회 응답의 locked를 쓴다.
  tier: 'pro' | 'free';
  // 무료 그룹이 볼 수 있는 최근 기간(일)
  windowDays: number;
  // @deprecated 경기 수 무료 한도는 2026-12 제거됨. 구버전 프론트 호환용 고정값.
  freeGamesUsed: number;
  // @deprecated
  freeGameLimit: number;
  // @deprecated
  remainingFreeGames: number;
  customerKey: string;
  prices: { monthly: number; yearly: number };
  monetizationStarted: boolean;
}

@Injectable()
export class SubscriptionService {
  private readonly logger = new Logger(SubscriptionService.name);

  constructor(
    @InjectRepository(Subscription)
    private readonly subRepo: Repository<Subscription>,
    @InjectRepository(Payment)
    private readonly payRepo: Repository<Payment>,
    @InjectRepository(Group)
    private readonly groupRepo: Repository<Group>,
    private readonly toss: TossBillingClient,
    private readonly dataSource: DataSource,
  ) {}

  private async findActiveSubscription(
    groupId: number,
  ): Promise<Subscription | null> {
    return this.subRepo.findOne({
      where: { group: { id: groupId }, status: In(ACTIVE_STATUSES) },
      order: { id: 'DESC' },
    });
  }

  // Group에 저장된 customerKey를 재사용하거나 없으면 생성해 저장한다.
  private async ensureCustomerKey(group: Group): Promise<string> {
    if (group.customerKey) return group.customerKey;
    const customerKey = randomUUID();
    await this.groupRepo.update(group.id, { customerKey });
    return customerKey;
  }

  async getStatus(groupId: number): Promise<SubscriptionStatusResponse> {
    const group = await this.groupRepo.findOne({ where: { id: groupId } });
    const customerKey = group ? await this.ensureCustomerKey(group) : '';
    const active = await this.findActiveSubscription(groupId);
    const monetizationStarted = !!(await this.dataSource
      .getRepository(AppSetting)
      .findOne({ where: { key: MONETIZATION_STARTED_KEY } }));

    return {
      subscribed: !!active,
      status: active ? active.status : 'none',
      billingCycle: active ? active.billingCycle : null,
      currentPeriodEnd: active ? active.currentPeriodEnd : null,
      cancelAtPeriodEnd: active ? active.cancelAtPeriodEnd : false,
      kind: active ? active.kind : null,
      tier: !monetizationStarted || active ? 'pro' : 'free',
      windowDays: getFreeWindowDays(),
      // 구버전 프론트는 monetizationStarted && remainingFreeGames <= 3 일 때 경고를 띄운다.
      // 유료화 시작은 새 프론트 배포 뒤에만 하므로 실사용 경로는 없지만, 경고가 뜨지 않게 둔다.
      freeGamesUsed: 0,
      freeGameLimit: 0,
      remainingFreeGames: 999,
      customerKey,
      prices: { monthly: getPrice('monthly'), yearly: getPrice('yearly') },
      monetizationStarted,
    };
  }

  async subscribe(
    groupId: number,
    userId: number,
    dto: BillingKeyRequestDto,
  ): Promise<{ status: 'active'; currentPeriodEnd: Date }> {
    // 그룹당 유효 유료 구독은 1개 — 중복/동시 호출 방지.
    // 무료 프로(comp) 기간 중 결제는 허용한다 — 결제 성공 트랜잭션에서 comp를 종료하고 교체.
    // 계좌이체(transfer) 기간은 돈을 낸 기간이라 덮지 않는다 — 결제 후 유니크 인덱스에
    // 걸려 청구만 되고 구독이 안 생기는 사고를 결제 전에 막는다.
    const activeCount = await this.subRepo.count({
      where: {
        group: { id: groupId },
        status: In(ACTIVE_STATUSES),
        kind: In(['paid', 'transfer']),
      },
    });
    if (activeCount > 0) {
      throw new ConflictException('이미 진행 중인 구독이 있습니다.');
    }

    const group = await this.groupRepo.findOne({ where: { id: groupId } });
    if (!group) {
      throw new HttpException('그룹을 찾을 수 없습니다.', HttpStatus.NOT_FOUND);
    }

    const customerKey = await this.ensureCustomerKey(group);
    const amount = getPrice(dto.billingCycle);
    const orderId = randomUUID();
    const orderName =
      dto.billingCycle === 'yearly' ? 'DNGG 연 구독' : 'DNGG 월 구독';

    // 발급 + 첫 결제는 하나의 단위. 결제 실패 시 빌링키를 저장하지 않는다.
    // 빌링키 발급 실패(이미 소비된 authKey·유효하지 않은 인증 등)는 결제 이전
    // 단계이므로 실패 Payment를 남기지 않고 정돈된 400으로 응답한다. (프론트가
    // authKey를 재제출해 같은 authKey로 재발급을 시도하면 토스가 거절하는데,
    // 이를 래핑하지 않으면 raw Error가 500으로 새어나간다.)
    let billingKey: string;
    try {
      ({ billingKey } = await this.toss.issueBillingKey(
        dto.authKey,
        customerKey,
      ));
    } catch (error) {
      throw new HttpException(
        error instanceof Error
          ? error.message
          : '카드 인증 정보가 유효하지 않습니다.',
        HttpStatus.BAD_REQUEST,
      );
    }

    let payment;
    try {
      payment = await this.toss.requestBillingPayment({
        billingKey,
        customerKey,
        amount,
        orderId,
        orderName,
      });
    } catch (error) {
      // 실패 이력만 기록 (subscription 미생성, billingKey 미저장)
      await this.payRepo.save(
        this.payRepo.create({
          group: { id: groupId } as Group,
          user: { id: userId } as any,
          amount,
          orderId,
          status: 'failed',
          failReason: error instanceof Error ? error.message : '결제 실패',
        }),
      );
      throw new HttpException(
        error instanceof Error ? error.message : '결제에 실패했습니다.',
        HttpStatus.PAYMENT_REQUIRED,
      );
    }

    const now = new Date();
    const currentPeriodEnd = addBillingPeriod(now, dto.billingCycle);

    try {
      await this.dataSource.transaction(async (manager) => {
        // 무료 프로(comp)가 유효 구독 자리를 차지하고 있으면 먼저 종료해야
        // 부분 유니크 인덱스(uq_active_subscription_per_group)에 걸리지 않는다.
        // 결제 실패 시에는 이 트랜잭션에 들어오지 않으므로 comp가 그대로 유지된다.
        // 남은 comp 기간은 반영하지 않는다 — 유료 첫 주기는 결제 시점부터.
        await manager
          .createQueryBuilder()
          .update(Subscription)
          .set({ status: 'canceled' as SubscriptionStatus })
          .where('"groupId" = :groupId', { groupId })
          .andWhere('kind = :kind', { kind: 'comp' })
          .andWhere('status IN (:...statuses)', { statuses: ACTIVE_STATUSES })
          .execute();
        const subscription = await manager.save(Subscription, {
          group: { id: groupId } as Group,
          billingCycle: dto.billingCycle,
          status: 'active' as SubscriptionStatus,
          currentPeriodStart: now,
          currentPeriodEnd,
          cancelAtPeriodEnd: false,
          billingKey,
          kind: 'paid',
        });
        await manager.save(Payment, {
          subscription,
          group: { id: groupId } as Group,
          user: { id: userId } as any,
          amount,
          orderId,
          externalPaymentId: payment.paymentKey,
          status: 'success',
          paidAt: now,
        });
      });
    } catch (error) {
      // 부분 유니크 인덱스(uq_active_subscription_per_group) 위반 —
      // 선(先) count 체크를 통과한 동시 요청이 여기서 걸린다.
      // 이미 결제는 성공한 상태이므로 성공 Payment는 남기고(위 트랜잭션 롤백으로
      // 미기록일 수 있어 별도 기록) 409로 응답, 중복분 환불은 수동 처리(스코프 제외).
      if (isUniqueViolation(error)) {
        await this.payRepo.save(
          this.payRepo.create({
            group: { id: groupId } as Group,
            user: { id: userId } as any,
            amount,
            orderId,
            externalPaymentId: payment.paymentKey,
            status: 'success',
            paidAt: now,
            failReason: '동시 구독 요청으로 중복 결제 발생 — 환불 대상',
          }),
        );
        throw new ConflictException(
          '이미 진행 중인 구독이 있습니다. 중복 결제는 확인 후 환불됩니다.',
        );
      }
      // 유니크 위반이 아닌 다른 persist 오류 — 원인이 무엇이든 토스 결제는
      // 이미 성공했으므로 반영 실패로 기록이 유실되면 안 된다. best-effort로
      // 성공 Payment를 남겨 나중에 확인/조치할 수 있게 하고, 원본 오류는
      // 그대로 rethrow한다(보정 기록 실패가 원본 오류를 가려서는 안 된다).
      try {
        await this.payRepo.save(
          this.payRepo.create({
            group: { id: groupId } as Group,
            user: { id: userId } as any,
            amount,
            orderId,
            externalPaymentId: payment.paymentKey,
            status: 'success',
            paidAt: now,
            failReason: '결제 성공했으나 구독 반영 실패 — 확인 필요',
          }),
        );
      } catch (compensationError) {
        this.logger.error(
          `그룹 ${groupId} 구독 신청: 결제 성공(orderId=${orderId}) 후 보정 Payment 기록에도 실패했습니다.`,
          compensationError instanceof Error
            ? compensationError.stack
            : String(compensationError),
        );
      }
      throw error;
    }

    return { status: 'active', currentPeriodEnd };
  }

  async cancel(groupId: number): Promise<{ cancelAtPeriodEnd: true }> {
    const active = await this.findActiveSubscription(groupId);
    if (!active) {
      throw new NotFoundException('해지할 구독이 없습니다.');
    }
    await this.subRepo.update(active.id, { cancelAtPeriodEnd: true });
    return { cancelAtPeriodEnd: true };
  }

  async resume(groupId: number): Promise<{ cancelAtPeriodEnd: false }> {
    const active = await this.findActiveSubscription(groupId);
    if (!active) {
      throw new NotFoundException('재활성화할 구독이 없습니다.');
    }
    // comp에는 billingKey가 없다. 해지 예약을 풀면 만료일에 갱신 크론이
    // 빌링키 없이 결제를 시도하므로 막는다.
    if (active.kind === 'comp') {
      throw new BadRequestException(
        '무료 프로 기간은 재활성화할 수 없습니다. 구독을 시작해 주세요.',
      );
    }
    if (active.kind === 'transfer') {
      throw new BadRequestException(
        '계좌이체 이용 기간은 자동 갱신되지 않습니다. 연장하려면 입금 신청을 해 주세요.',
      );
    }
    await this.subRepo.update(active.id, { cancelAtPeriodEnd: false });
    return { cancelAtPeriodEnd: false };
  }

  // 결제 없는 무료 프로(comp)를 부여한다. 이미 유효 구독(유료·comp 무관)이
  // 있으면 아무것도 하지 않는다(에러 아님). 부여했으면 true.
  // manager를 넘기면 호출자의 트랜잭션 안에서 실행된다.
  async grantComp(
    groupId: number,
    days: number,
    manager: EntityManager = this.dataSource.manager,
    now: Date = new Date(),
  ): Promise<boolean> {
    const repo = manager.getRepository(Subscription);
    const existing = await repo.count({
      where: { group: { id: groupId }, status: In(ACTIVE_STATUSES) },
    });
    if (existing > 0) return false;
    const currentPeriodEnd = new Date(
      now.getTime() + days * 24 * 60 * 60 * 1000,
    );
    await repo.save({
      group: { id: groupId } as Group,
      kind: 'comp',
      billingCycle: 'monthly',
      status: 'active' as SubscriptionStatus,
      currentPeriodStart: now,
      currentPeriodEnd,
      cancelAtPeriodEnd: true,
      billingKey: null as unknown as string,
    });
    return true;
  }

  // 관리자 직접 부여: 유료 구독이 있으면 거부(결제 중인 팀을 무료로 덮지 않는다).
  // 이미 comp가 있으면 종료하고 새 만료일로 교체한다(기간 합산 없음 — 결과 예측이 쉽다).
  // days가 null이면 무기한(PERMANENT_COMP_END).
  async adminGrantComp(
    groupId: number,
    days: number | null,
    adminUserId: number,
    note: string | null,
    now: Date = new Date(),
  ): Promise<{ currentPeriodEnd: Date }> {
    const currentPeriodEnd =
      days === null
        ? PERMANENT_COMP_END
        : new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
    await this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(Subscription);
      const active = await repo.find({
        where: { group: { id: groupId }, status: In(ACTIVE_STATUSES) },
      });
      if (active.some((sub) => sub.kind !== 'comp')) {
        throw new ConflictException(
          '유료 구독 중인 그룹에는 무료 프로를 부여할 수 없습니다.',
        );
      }
      // 부분 유니크 인덱스(그룹당 유효 구독 1개) 때문에 기존 comp를 먼저 종료한다.
      for (const sub of active) {
        await repo.update(sub.id, { status: 'canceled' as SubscriptionStatus });
      }
      await repo.save({
        group: { id: groupId } as Group,
        kind: 'comp',
        billingCycle: 'monthly',
        status: 'active' as SubscriptionStatus,
        currentPeriodStart: now,
        currentPeriodEnd,
        cancelAtPeriodEnd: true,
        billingKey: null as unknown as string,
        grantedBy: adminUserId,
        note: note?.trim() ? note.trim() : null,
      });
    });
    return { currentPeriodEnd };
  }

  // 관리자 회수: 유효 comp만 즉시 종료한다. 유료 구독은 건드리지 않는다.
  async adminRevokeComp(groupId: number): Promise<void> {
    const comp = await this.subRepo.findOne({
      where: {
        group: { id: groupId },
        status: In(ACTIVE_STATUSES),
        kind: 'comp',
      },
    });
    if (!comp) {
      throw new NotFoundException('회수할 무료 프로가 없습니다.');
    }
    await this.subRepo.update(comp.id, {
      status: 'canceled' as SubscriptionStatus,
    });
  }

  // 관리자 "프로 끄기": 종류와 무관하게 유효 구독을 지금 종료한다.
  // 카드(paid)도 끝내면 이후 자동 갱신 결제가 멈춘다. 돈을 돌려줘야 하면 환불은 따로 기록한다.
  async adminEndSubscription(
    groupId: number,
    now: Date = new Date(),
  ): Promise<{ ended: number }> {
    const active = await this.subRepo.find({
      where: { group: { id: groupId }, status: In(ACTIVE_STATUSES) },
    });
    if (active.length === 0) {
      throw new NotFoundException('종료할 프로(구독)가 없습니다.');
    }
    for (const sub of active) {
      await this.subRepo.update(sub.id, {
        status: 'canceled' as SubscriptionStatus,
        cancelAtPeriodEnd: true,
        currentPeriodEnd: now,
      });
    }
    return { ended: active.length };
  }

  // 관리자 만료일 변경(장애 보상 연장·실수 정정). 카드 구독은 다음 결제일이 바뀌므로 막는다.
  // 리마인드를 다시 받도록 reminderSentAt을 비운다.
  async adminSetPeriodEnd(
    groupId: number,
    periodEnd: Date,
    now: Date = new Date(),
  ): Promise<{ currentPeriodEnd: Date }> {
    if (Number.isNaN(periodEnd.getTime()) || periodEnd <= now) {
      throw new BadRequestException(
        '만료일은 지금 이후여야 합니다. 바로 끝내려면 프로 끄기를 쓰세요.',
      );
    }
    const active = await this.findActiveSubscription(groupId);
    if (!active) {
      throw new NotFoundException(
        '유효한 프로가 없습니다. 먼저 무료 프로를 부여하세요.',
      );
    }
    if (active.kind === 'paid') {
      throw new ConflictException(
        '카드 자동결제 구독은 만료일을 바꿀 수 없습니다(다음 결제일이 바뀝니다).',
      );
    }
    await this.subRepo.update(active.id, {
      currentPeriodEnd: periodEnd,
      reminderSentAt: null,
    });
    return { currentPeriodEnd: periodEnd };
  }

  // 신규 그룹 프로 체험: 유료화가 시작된 뒤에 만들어진 그룹에만 30일 comp를 준다.
  // 호출자는 그룹 생성 트랜잭션이 커밋된 뒤 부르고, 실패해도 가입을 실패시키지 않는다
  // (체험 누락은 관리자가 복구 가능, 가입 실패는 사용자가 이탈한다).
  async grantTrialIfStarted(groupId: number): Promise<boolean> {
    const started = await this.dataSource
      .getRepository(AppSetting)
      .findOne({ where: { key: MONETIZATION_STARTED_KEY } });
    if (!started) return false;
    return this.grantComp(groupId, TRIAL_COMP_DAYS);
  }

  // 그룹 삭제 시 호출 — 유효 구독을 즉시 종료하고 자동결제를 중단한다.
  // 주의: repository.update()의 중첩 relation where({ group: { id } })는
  // TypeORM에서 신뢰할 수 없어(조용히 no-op 되면 삭제된 그룹에 크론이 계속
  // 청구) QueryBuilder로 FK 컬럼(groupId)을 직접 지정한다.
  async cancelForGroup(groupId: number): Promise<void> {
    await this.subRepo
      .createQueryBuilder()
      .update(Subscription)
      .set({ status: 'canceled', cancelAtPeriodEnd: true })
      .where('"groupId" = :groupId AND status IN (:...statuses)', {
        groupId,
        statuses: ACTIVE_STATUSES,
      })
      .execute();
  }

  async getPayments(
    groupId: number,
    page = 1,
  ): Promise<{ items: Payment[]; page: number; hasMore: boolean }> {
    const limit = 20;
    const items = await this.payRepo.find({
      where: { group: { id: groupId } },
      order: { id: 'DESC' },
      skip: (page - 1) * limit,
      take: limit + 1,
    });
    const hasMore = items.length > limit;
    return { items: hasMore ? items.slice(0, limit) : items, page, hasMore };
  }

  // 크론이 매일 호출. currentPeriodEnd가 지난 유효 구독을 빌링키로 갱신한다.
  async renewDueSubscriptions(now: Date): Promise<void> {
    const due = await this.subRepo.find({
      where: {
        status: In(ACTIVE_STATUSES),
        currentPeriodEnd: LessThanOrEqual(now),
      },
      relations: ['group'],
    });

    for (const sub of due) {
      try {
        // 해지 예약된 구독은 기간 만료 시 결제 없이 종료.
        // comp(무료 프로)·transfer(계좌이체)는 빌링키가 없으므로 해지 예약 여부와 무관하게 결제하지 않는다
        // (resume 차단이 뚫리거나 데이터가 수동 수정된 경우의 이중 방어).
        if (sub.cancelAtPeriodEnd || NON_BILLING_KINDS.includes(sub.kind)) {
          await this.subRepo.update(sub.id, { status: 'canceled' });
          continue;
        }

        const amount = getPrice(sub.billingCycle);
        // (구독, 주기) 단위로 결정적인 orderId — 재시도 시 동일한 값이 재사용된다.
        // Toss의 멱등성 처리와 Payment.orderId 유니크 제약이 함께 이중 결제를 막는다.
        const orderId = `renew_${sub.id}_${sub.currentPeriodEnd.toISOString()}`;
        const orderName =
          sub.billingCycle === 'yearly'
            ? 'DNGG 연 구독 갱신'
            : 'DNGG 월 구독 갱신';

        // 이 orderId로 이전에 남은 failed Payment 행 유무로 Idempotency-Key를 구분한다:
        // (A) failed 행 없음 — 성공 후 DB persist 실패로 인한 재시도일 수 있으므로
        //     결정적인 orderId를 그대로 써서 토스의 원래 성공 응답을 재수신한다.
        // (B) failed 행 있음 — 영속화된 실패 횟수(attemptCount)를 키에 포함한다.
        //     날짜 기반 키는 잔여 이중결제 창이 있었다: 토스 성공 + DB persist 실패
        //     시에는 실패 행이 그대로 남아 있는데(카운트 불변), 다음날 크론이 새
        //     날짜로 신선한 키를 만들어 토스에 재청구하면 실제로 두 번 결제된다.
        //     attemptCount는 거절이 DB에 기록될 때만 증가하므로:
        //     - 토스 성공 + persist 실패 → count 불변 → 다음날도 같은 키 →
        //       토스가 이전 성공을 그대로 replay → 정상적으로 성공 처리된다.
        //     - 진짜 거절 → count 증가 → 다음날은 새 키 → 실제 재시도가 된다.
        const previousFailure = await this.payRepo.findOne({
          where: { orderId, status: 'failed' },
        });
        const idempotencyKey = previousFailure
          ? `${orderId}_retry_${previousFailure.attemptCount}`
          : undefined;

        let payment: { paymentKey: string };
        try {
          payment = await this.toss.requestBillingPayment({
            billingKey: sub.billingKey,
            customerKey: sub.group.customerKey,
            amount,
            orderId,
            orderName,
            ...(idempotencyKey ? { idempotencyKey } : {}),
          });
        } catch (error) {
          // 실제 결제 실패 — 유예 기간 계산 후 상태 전환, 실패 이력 기록(best-effort)
          const graceEnd = computeGraceEnd(sub.currentPeriodEnd);
          const nextStatus = now > graceEnd ? 'expired' : 'past_due';
          await this.subRepo.update(sub.id, { status: nextStatus });
          // orderId는 (구독, 주기)당 결정적 — 이전 실패 기록이 있으면 갱신,
          // 없으면 새로 생성한다. 이렇게 해야 나중에 결제가 성공했을 때
          // 같은 orderId로 success 전환이 가능하다(유니크 제약 충돌 방지).
          const failReason =
            error instanceof Error ? error.message : '갱신 실패';
          const existingFailed = await this.payRepo.findOne({
            where: { orderId },
          });
          if (existingFailed) {
            await this.payRepo.update(existingFailed.id, {
              status: 'failed',
              failReason,
              attemptCount: (existingFailed.attemptCount ?? 0) + 1,
            });
          } else {
            await this.payRepo.save(
              this.payRepo.create({
                subscription: { id: sub.id } as Subscription,
                group: { id: sub.group.id } as Group,
                amount,
                orderId,
                status: 'failed',
                failReason,
                attemptCount: 1,
              }),
            );
          }
          continue;
        }

        // 결제는 성공했다 — 이제 기간 연장 + 결제 기록 persist를 시도한다.
        // 여기서 실패해도 결제는 이미 완료된 것이므로 실패로 오분류하면 안 된다.
        // (트랜잭션 롤백으로 기간이 늘지 않으므로 다음 크론이 동일 orderId로 재시도한다.)
        try {
          // 드리프트 방지: 이전 종료일 기준으로 다음 주기 계산
          const nextEnd = addBillingPeriod(
            sub.currentPeriodEnd,
            sub.billingCycle,
          );
          // 기간 연장과 결제 기록은 한 트랜잭션 — 하나만 커밋되어
          // "기간은 늘었는데 결제 기록이 없음" 또는 그 반대가 생기지 않게 한다.
          // Payment는 orderId로 upsert한다 — 이전 시도(예: 거절 후 재시도)가
          // 남긴 failed 행이 있으면 success로 전환하고, 없으면 새로 삽입한다.
          // (같은 orderId로 insert하면 유니크 제약 충돌 → 영구 past_due 발생)
          await this.dataSource.transaction(async (manager) => {
            const existing = await manager.findOne(Payment, {
              where: { orderId },
            });
            if (existing) {
              await manager.update(Payment, existing.id, {
                status: 'success',
                externalPaymentId: payment.paymentKey,
                paidAt: now,
                // 이전 실패 사유가 success 행에 잔존하지 않도록 초기화
                // (attemptCount는 이력으로 그대로 둔다).
                failReason: null,
              });
            } else {
              await manager.save(Payment, {
                subscription: { id: sub.id } as Subscription,
                group: { id: sub.group.id } as Group,
                amount,
                orderId,
                externalPaymentId: payment.paymentKey,
                status: 'success',
                paidAt: now,
              });
            }
            await manager.update(Subscription, sub.id, {
              status: 'active',
              currentPeriodStart: sub.currentPeriodEnd,
              currentPeriodEnd: nextEnd,
            });
          });
        } catch (error) {
          this.logger.error(
            `구독 ${sub.id} 갱신: Toss 결제(orderId=${orderId})는 성공했지만 DB 반영에 실패했습니다. ` +
              '구독 상태는 변경하지 않으며, 다음 크론 실행 시 동일 orderId로 재시도됩니다.',
            error instanceof Error ? error.stack : String(error),
          );
        }
      } catch (error) {
        // 예상치 못한 오류 — 다른 구독 처리에 영향을 주지 않도록 격리
        this.logger.error(
          `구독 ${sub.id} 갱신 처리 중 예상치 못한 오류가 발생했습니다.`,
          error instanceof Error ? error.stack : String(error),
        );
      }
    }
  }
}

// Postgres 유니크 제약 위반(23505) 판별. TypeORM QueryFailedError는
// driverError.code에 SQLSTATE를 담는다.
function isUniqueViolation(error: unknown): boolean {
  const code =
    (error as { driverError?: { code?: string }; code?: string })?.driverError
      ?.code ?? (error as { code?: string })?.code;
  return code === '23505';
}
