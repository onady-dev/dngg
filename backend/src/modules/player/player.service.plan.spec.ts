import { PlayerService } from './player.service';
import {
  maskContribution,
  maskTeamImpact,
  TEAM_IMPACT_LOCKED_FIELDS,
} from './plan-mask';

// 무료 플랜(선수 소속 그룹 기준) 선수 리포트: 최근 기간 하한 + 누적 수치·순위 마스킹
const SINCE = '2027-03-02';
const FREE = { tier: 'free' as const, since: SINCE, windowDays: 30 };
const PRO = { tier: 'pro' as const, since: null, windowDays: 30 };

const makeService = (plan: typeof FREE | typeof PRO) => {
  const playerRepository = {
    findById: jest.fn().mockResolvedValue({ id: 7, groupId: 3 }),
  };
  const teamImpactRepository = {
    findFinishedGames: jest.fn().mockResolvedValue([]),
    findGroupFinishedParticipants: jest.fn().mockResolvedValue([]),
    aggregateTeamByItem: jest.fn().mockResolvedValue([]),
    aggregateSelfByItem: jest.fn().mockResolvedValue([]),
    findTeammates: jest.fn().mockResolvedValue([]),
  };
  const abilityRepository = {
    aggregateGroupAbility: jest.fn().mockResolvedValue([]),
    aggregateGamesPlayed: jest.fn().mockResolvedValue([]),
  };
  const planService = { getGroupPlan: jest.fn().mockResolvedValue(plan) };
  const service = new PlayerService(
    playerRepository as any,
    {} as any,
    abilityRepository as any,
    teamImpactRepository as any,
    planService as any,
  );
  return { service, teamImpactRepository, abilityRepository, planService };
};

describe('PlayerService 무료 플랜', () => {
  test('contribution: 선수 소속 그룹 플랜으로 시즌 무시·하한 적용·OVR/순위 숨김', async () => {
    const { service, teamImpactRepository, planService } = makeService(FREE);
    const result: any = await service.getPlayerContribution(7, 42);
    expect(planService.getGroupPlan).toHaveBeenCalledWith(3);
    expect(
      teamImpactRepository.findGroupFinishedParticipants,
    ).toHaveBeenCalledWith(3, undefined, SINCE);
    expect(result.locked).toBe(true);
    expect(result.ovr).toBeNull();
    expect(result.windowDays).toBe(30);
    expect(result.rank).toBeNull();
    expect(Array.isArray(result.axes)).toBe(true);
  });

  test('team-impact: 하한 적용 + 누적 수치 마스킹', async () => {
    const { service, teamImpactRepository } = makeService(FREE);
    const result: any = await service.getPlayerTeamImpact(7, 42);
    expect(teamImpactRepository.findFinishedGames).toHaveBeenCalledWith(
      7,
      undefined,
      SINCE,
    );
    expect(result.locked).toBe(true);
    expect(result.record).toBeNull();
    expect(result.bestTeammates).toEqual([]);
    expect(Array.isArray(result.contributions)).toBe(true);
    expect(Array.isArray(result.games)).toBe(true);
  });

  test('ability: 하한만 적용', async () => {
    const { service, abilityRepository } = makeService(FREE);
    await service.getPlayerAbility(7, 42);
    expect(abilityRepository.aggregateGroupAbility).toHaveBeenCalledWith(
      3,
      undefined,
      SINCE,
    );
  });

  test('pro면 시즌 그대로·하한 없음·마스킹 없음', async () => {
    const { service, teamImpactRepository } = makeService(PRO);
    const result: any = await service.getPlayerContribution(7, 42);
    expect(
      teamImpactRepository.findGroupFinishedParticipants,
    ).toHaveBeenCalledWith(3, 42, null);
    expect(result.locked).toBeUndefined();
  });
});

describe('plan-mask', () => {
  test('maskContribution은 레이더용 환산 점수를 남기고 원값·OVR·순위·출석을 숨긴다', () => {
    const masked = maskContribution(
      {
        playerId: 7,
        groupId: 3,
        hasData: true,
        poolSize: 10,
        ovr: 88,
        rank: 2,
        attendance: { played: 5, total: 6 },
        closeMargin: 5,
        axes: [
          { key: 'win', label: '승리', score: 90, groupAvgScore: 70, raw: 2.4 },
        ],
      },
      30,
    );
    expect(masked).toMatchObject({
      ovr: null,
      rank: null,
      attendance: null,
      locked: true,
      axes: [{ key: 'win', score: 90, groupAvgScore: 70, raw: null }],
    });
  });

  test('maskTeamImpact는 공유 카드·최근 경기 필드만 남긴다', () => {
    const full: any = {
      playerId: 7,
      groupId: 3,
      finishedGames: 4,
      hasData: true,
      contributions: [
        { key: 'scoring', label: '득점', share: 0.3, present: true },
      ],
      games: [{ gameId: 1 }],
      bestTeammates: [{ playerId: 2 }],
    };
    for (const f of TEAM_IMPACT_LOCKED_FIELDS) full[f] = 1;
    const masked: any = maskTeamImpact(full, 30);
    for (const f of TEAM_IMPACT_LOCKED_FIELDS) expect(masked[f]).toBeNull();
    expect(masked.bestTeammates).toEqual([]);
    expect(masked.contributions).toEqual(full.contributions);
    expect(masked.games).toEqual(full.games);
    expect(masked.finishedGames).toBe(4);
  });
});
