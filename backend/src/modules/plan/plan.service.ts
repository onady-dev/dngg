import { Injectable } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { AppSetting } from 'src/entities/AppSetting.entity';
import { Subscription } from 'src/entities/Subscription.entity';
import { MONETIZATION_STARTED_KEY } from '../admin/admin.constants';
import { ACTIVE_STATUSES } from '../subscription/subscription.constants';
import { getFreeWindowDays } from './plan.config';

export type PlanTier = 'pro' | 'free';

export interface GroupPlan {
  tier: PlanTier;
  // 무료 창의 시작 날짜(KST, 'YYYY-MM-DD', 당일 포함). pro면 null.
  since: string | null;
  windowDays: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

// 최근 windowDays일(오늘 포함)의 첫 날짜를 KST 기준 'YYYY-MM-DD'로.
// game.date는 사용자가 한국 날짜로 입력하므로 KST로 맞춘다.
export function computeSince(now: Date, windowDays: number): string {
  const kstToday = new Date(now.getTime() + KST_OFFSET_MS);
  const start = new Date(kstToday.getTime() - (windowDays - 1) * DAY_MS);
  return start.toISOString().slice(0, 10);
}

// 판정 키는 "보는 대상 그룹"이다 — 보는 사람의 로그인·소속과 무관하다.
@Injectable()
export class PlanService {
  constructor(private readonly dataSource: DataSource) {}

  async getGroupPlan(
    groupId: number,
    now: Date = new Date(),
  ): Promise<GroupPlan> {
    const windowDays = getFreeWindowDays();
    // 순차 조회: 유료화 미시작(현재 운영 상태)이면 쿼리 1회로 끝난다(커넥션 풀 보호).
    const started = await this.dataSource
      .getRepository(AppSetting)
      .findOne({ where: { key: MONETIZATION_STARTED_KEY } });
    if (!started) return { tier: 'pro', since: null, windowDays };

    const active = await this.dataSource.getRepository(Subscription).count({
      where: { group: { id: Number(groupId) }, status: In(ACTIVE_STATUSES) },
    });
    if (active > 0) return { tier: 'pro', since: null, windowDays };

    return { tier: 'free', since: computeSince(now, windowDays), windowDays };
  }
}
