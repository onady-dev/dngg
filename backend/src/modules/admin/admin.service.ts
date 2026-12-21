import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { DataSource, In, MoreThanOrEqual, Repository } from 'typeorm';
import { AppSetting } from 'src/entities/AppSetting.entity';
import { Group } from 'src/entities/Group.entity';
import { Subscription } from 'src/entities/Subscription.entity';
import { Payment } from 'src/entities/Payment.entity';
import { User } from 'src/entities/User.entity';
import { TransferRequest } from 'src/entities/TransferRequest.entity';
import {
  AdminTransferRow,
  TransferService,
} from '../subscription/transfer.service';
import { MONETIZATION_STARTED_KEY } from './admin.constants';
import { ACTIVE_STATUSES } from '../subscription/subscription.constants';
import { SubscriptionService } from '../subscription/subscription.service';
import { FOUNDING_COMP_DAYS } from '../plan/plan.constants';

const EMAIL_LIKE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

export interface SubscriptionRow {
  id: number;
  kind: string;
  status: string;
  billingCycle: string;
  currentPeriodStart: Date;
  currentPeriodEnd: Date;
  cancelAtPeriodEnd: boolean;
  note: string | null;
  createdAt: Date;
}

@Injectable()
export class AdminService {
  constructor(
    @InjectRepository(AppSetting)
    private readonly settingRepo: Repository<AppSetting>,
    @InjectRepository(Group)
    private readonly groupRepo: Repository<Group>,
    @InjectRepository(Subscription)
    private readonly subRepo: Repository<Subscription>,
    @InjectRepository(Payment)
    private readonly payRepo: Repository<Payment>,
    private readonly dataSource: DataSource,
    private readonly jwtService: JwtService,
    private readonly subscriptionService: SubscriptionService,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    @InjectRepository(TransferRequest)
    private readonly transferRepo: Repository<TransferRequest>,
    private readonly transferService: TransferService,
  ) {}

  // 그룹 결제 상세: 연락처·현재 구독·구독 이력·결제(환불 포함)·입금 신청 이력.
  // billingKey가 응답에 섞이지 않도록 모든 필드를 명시적으로 매핑한다.
  async getGroupBilling(groupId: number): Promise<{
    group: { id: number; name: string; isDeleted: boolean };
    contacts: { email: string; name: string | null; isEmail: boolean }[];
    activeSubscription: SubscriptionRow | null;
    subscriptions: SubscriptionRow[];
    payments: {
      id: number;
      amount: number;
      status: string;
      orderId: string;
      paidAt: Date | null;
      refundedAmount: number | null;
      refundedAt: Date | null;
      failReason: string | null;
      createdAt: Date;
    }[];
    transfers: AdminTransferRow[];
  }> {
    const group = await this.groupRepo.findOne({ where: { id: groupId } });
    if (!group) throw new NotFoundException('그룹을 찾을 수 없습니다.');

    const users = await this.userRepo.find({
      where: { groupId },
      select: { id: true, email: true, name: true },
      order: { id: 'ASC' },
    });
    const subs = await this.subRepo.find({
      where: { group: { id: groupId } },
      order: { id: 'DESC' },
    });
    const payments = await this.payRepo.find({
      where: { group: { id: groupId } },
      order: { id: 'DESC' },
    });
    const toSubRow = (sub: Subscription): SubscriptionRow => ({
      id: sub.id,
      kind: sub.kind,
      status: sub.status,
      billingCycle: sub.billingCycle,
      currentPeriodStart: sub.currentPeriodStart,
      currentPeriodEnd: sub.currentPeriodEnd,
      cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
      note: sub.note ?? null,
      createdAt: sub.createdAt,
    });
    const active = subs.find((sub) => ACTIVE_STATUSES.includes(sub.status));

    return {
      group: { id: group.id, name: group.name, isDeleted: group.isDeleted },
      contacts: users.map((u) => ({
        email: u.email,
        name: u.name ?? null,
        isEmail: EMAIL_LIKE.test(u.email ?? ''),
      })),
      activeSubscription: active ? toSubRow(active) : null,
      subscriptions: subs.map(toSubRow),
      payments: payments.map((p) => ({
        id: p.id,
        amount: p.amount,
        status: p.status,
        orderId: p.orderId,
        paidAt: p.paidAt ?? null,
        refundedAmount: p.refundedAmount ?? null,
        refundedAt: p.refundedAt ?? null,
        failReason: p.failReason ?? null,
        createdAt: p.createdAt,
      })),
      transfers: await this.transferService.adminListForGroup(groupId),
    };
  }

  // 매출 요약: 최근 12개월(KST 월) 입금·환불·순매출 + 누적 + 지금 프로 그룹 수.
  // 결제 건수가 적어 JS에서 집계한다(타임존 변환을 DB 설정에 맡기지 않는다).
  async getRevenue(now: Date = new Date()): Promise<{
    months: {
      month: string;
      gross: number;
      refunds: number;
      net: number;
      count: number;
    }[];
    totals: { gross: number; refunds: number; net: number; count: number };
    activeByKind: { paid: number; transfer: number; comp: number };
    pendingTransfers: number;
  }> {
    const monthKey = (d: Date) => {
      const kst = new Date(d.getTime() + KST_OFFSET_MS);
      return `${kst.getUTCFullYear()}-${String(kst.getUTCMonth() + 1).padStart(2, '0')}`;
    };
    const keys: string[] = [];
    const kstNow = new Date(now.getTime() + KST_OFFSET_MS);
    for (let i = 0; i < 12; i++) {
      const d = new Date(
        Date.UTC(kstNow.getUTCFullYear(), kstNow.getUTCMonth() - i, 15),
      );
      keys.push(
        `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`,
      );
    }
    const byMonth = new Map(
      keys.map((k) => [k, { month: k, gross: 0, refunds: 0, net: 0, count: 0 }]),
    );

    const payments = await this.payRepo.find({
      where: { status: 'success' },
      select: {
        id: true,
        amount: true,
        paidAt: true,
        createdAt: true,
        refundedAmount: true,
        refundedAt: true,
      },
    });
    const totals = { gross: 0, refunds: 0, net: 0, count: 0 };
    for (const p of payments) {
      totals.gross += p.amount;
      totals.count += 1;
      const paidRow = byMonth.get(monthKey(p.paidAt ?? p.createdAt));
      if (paidRow) {
        paidRow.gross += p.amount;
        paidRow.count += 1;
      }
      if (p.refundedAmount) {
        totals.refunds += p.refundedAmount;
        const refundRow = byMonth.get(
          monthKey(p.refundedAt ?? p.paidAt ?? p.createdAt),
        );
        if (refundRow) refundRow.refunds += p.refundedAmount;
      }
    }
    totals.net = totals.gross - totals.refunds;
    for (const row of byMonth.values()) row.net = row.gross - row.refunds;

    const active = await this.subRepo.find({
      where: { status: In(ACTIVE_STATUSES) },
      select: { id: true, kind: true },
    });
    const activeByKind = { paid: 0, transfer: 0, comp: 0 };
    for (const sub of active) {
      if (sub.kind in activeByKind) activeByKind[sub.kind] += 1;
    }
    const pendingTransfers = await this.transferRepo.count({
      where: { status: 'pending' },
    });

    return {
      months: keys.map((k) => byMonth.get(k)!),
      totals,
      activeByKind,
      pendingTransfers,
    };
  }

  // 최근 N일 안에 만료되는 프로(무료·계좌이체) — 연장 연락할 대상
  async getExpiringSoon(
    days: number,
    now: Date = new Date(),
  ): Promise<
    { groupId: number; groupName: string; kind: string; periodEnd: Date }[]
  > {
    const subs = await this.subRepo.find({
      where: {
        status: In(ACTIVE_STATUSES),
        kind: In(['comp', 'transfer']),
        currentPeriodEnd: MoreThanOrEqual(now),
      },
      relations: ['group'],
      order: { currentPeriodEnd: 'ASC' },
    });
    const limit = now.getTime() + days * 24 * 60 * 60 * 1000;
    return subs
      .filter((sub) => sub.group && sub.currentPeriodEnd.getTime() <= limit)
      .map((sub) => ({
        groupId: sub.group.id,
        groupName: sub.group.name,
        kind: sub.kind,
        periodEnd: sub.currentPeriodEnd,
      }));
  }

  async getMonetization(): Promise<{
    started: boolean;
    startedAt: string | null;
  }> {
    const row = await this.settingRepo.findOne({
      where: { key: MONETIZATION_STARTED_KEY },
    });
    return { started: !!row, startedAt: row?.value ?? null };
  }

  // 유료화 시작 (단방향). 설정 기록과 창립 그룹 무료 프로 부여는 한 트랜잭션 —
  // 설정 PK 중복(23505)이 동시/중복 클릭 방지선이고, 그때 comp 부여도 함께 롤백된다.
  // (2026-12 개편 전에는 freeGamesUsed를 기존 게임 수로 backfill해 10경기 넘은
  //  활성 그룹이 즉시 잠겼다 — 경기 수 한도 자체를 없애며 제거.)
  async startMonetization(
    now: Date,
  ): Promise<{ startedAt: string; compGranted: number }> {
    const startedAt = now.toISOString();
    let compGranted = 0;
    try {
      await this.dataSource.transaction(async (manager) => {
        await manager.insert(AppSetting, {
          key: MONETIZATION_STARTED_KEY,
          value: startedAt,
        });
        // 삭제되지 않은 기존 그룹 전원 (그룹 삭제는 isDeleted 플래그 방식).
        // 이미 유효 구독이 있는 그룹은 grantComp가 건너뛴다.
        const groups = await manager.find(Group, {
          select: { id: true },
          where: { isDeleted: false },
        });
        for (const group of groups) {
          const granted = await this.subscriptionService.grantComp(
            group.id,
            FOUNDING_COMP_DAYS,
            manager,
            now,
          );
          if (granted) compGranted += 1;
        }
      });
    } catch (error: any) {
      if (error?.code === '23505') {
        throw new ConflictException('이미 유료화가 시작되었습니다.');
      }
      throw error;
    }
    return { startedAt, compGranted };
  }

  async grantComp(
    groupId: number,
    days: number | null,
    adminUserId: number,
    note: string | null,
  ): Promise<{ currentPeriodEnd: Date }> {
    const group = await this.groupRepo.findOne({
      where: { id: groupId, isDeleted: false },
    });
    if (!group) {
      throw new NotFoundException('그룹을 찾을 수 없습니다.');
    }
    return this.subscriptionService.adminGrantComp(
      groupId,
      days,
      adminUserId,
      note,
    );
  }

  async revokeComp(groupId: number): Promise<{ revoked: true }> {
    await this.subscriptionService.adminRevokeComp(groupId);
    return { revoked: true };
  }

  async getGroups(): Promise<
    {
      id: number;
      name: string;
      gameCount: number;
      freeGamesUsed: number;
      subscriptionStatus: string;
      // 'paid' | 'comp'(무료 프로) | 'transfer'(계좌이체) | null(구독 없음)
      subscriptionKind: string | null;
      subscriptionPeriodEnd: Date | null;
      // 관리자 부여 comp의 사유
      compNote: string | null;
    }[]
  > {
    const groups = await this.groupRepo.find({
      where: { isDeleted: false },
      order: { id: 'ASC' },
    });
    const counts: { groupId: number; count: number }[] =
      await this.dataSource.query(
        'SELECT "groupId", COUNT(*)::int AS count FROM "game" WHERE "status" != \'DELETED\' GROUP BY "groupId"',
      );
    const countMap = new Map(
      counts.map((row) => [Number(row.groupId), Number(row.count)]),
    );
    const activeSubs = await this.subRepo.find({
      where: { status: In(ACTIVE_STATUSES) },
      relations: ['group'],
    });
    const subMap = new Map(
      activeSubs.filter((sub) => sub.group).map((sub) => [sub.group.id, sub]),
    );
    return groups.map((group) => ({
      id: group.id,
      name: group.name,
      gameCount: countMap.get(group.id) ?? 0,
      freeGamesUsed: group.freeGamesUsed,
      subscriptionStatus: subMap.get(group.id)?.status ?? 'none',
      subscriptionKind: subMap.get(group.id)?.kind ?? null,
      subscriptionPeriodEnd: subMap.get(group.id)?.currentPeriodEnd ?? null,
      compNote: subMap.get(group.id)?.note ?? null,
    }));
  }

  async getSubscriptionOverview(): Promise<{
    statusCounts: { status: string; count: number }[];
    recentPayments: {
      id: number;
      groupName: string;
      amount: number;
      status: string;
      orderId: string;
      paidAt: Date | null;
      failReason: string | null;
    }[];
  }> {
    const statusCounts: { status: string; count: number }[] = await this.subRepo
      .createQueryBuilder('sub')
      .select('sub.status', 'status')
      .addSelect('COUNT(*)::int', 'count')
      .groupBy('sub.status')
      .getRawMany();
    const payments = await this.payRepo.find({
      order: { id: 'DESC' },
      take: 20,
      relations: ['group'],
    });
    // billingKey는 Subscription에만 있지만, 명시적 필드 매핑으로 이중 방어한다.
    const recentPayments = payments.map((payment) => ({
      id: payment.id,
      groupName: payment.group?.name ?? '(삭제된 그룹)',
      amount: payment.amount,
      status: payment.status,
      orderId: payment.orderId,
      paidAt: payment.paidAt ?? null,
      failReason: payment.failReason ?? null,
    }));
    return { statusCounts, recentPayments };
  }

  // 그룹 전환용 스코프 토큰 — 기존 groupId 신뢰 모델을 그대로 통과시키기 위해
  // 대상 groupId를 담은 JWT를 재발급한다. role=admin 유지(게이팅 우회용).
  async switchGroup(
    admin: { userId: number; email: string },
    groupId: number,
  ): Promise<{ accessToken: string; groupId: number }> {
    const group = await this.groupRepo.findOne({
      where: { id: groupId, isDeleted: false },
    });
    if (!group) {
      throw new NotFoundException('그룹을 찾을 수 없습니다.');
    }
    const payload = {
      userId: admin.userId,
      email: admin.email,
      groupId,
      role: 'admin',
    };
    return { accessToken: this.jwtService.sign(payload), groupId };
  }
}
