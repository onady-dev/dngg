import { LogService } from './log.service';
import { trimToLeaders } from './rankings.util';
import { RankingItem } from './rankings.types';

// 무료 플랜(보는 대상 그룹 기준)이 로그·랭킹 조회에 적용되는지 검증한다.
const SINCE = '2027-03-02';
const FREE = { tier: 'free' as const, since: SINCE, windowDays: 30 };
const PRO = { tier: 'pro' as const, since: null, windowDays: 30 };

const makeService = (plan: typeof FREE | typeof PRO) => {
  const logRepository = {
    findByGroupId: jest.fn().mockResolvedValue([]),
    findDailyDates: jest.fn().mockResolvedValue([]),
    findByDaily: jest.fn().mockResolvedValue([]),
    findDailyLogsWithGame: jest.fn().mockResolvedValue([]),
    findByPlayerId: jest.fn().mockResolvedValue([]),
  };
  const rankingsRepository = {
    aggregateRankings: jest.fn().mockResolvedValue([]),
    aggregateLoggedGamesPlayed: jest.fn().mockResolvedValue([]),
    aggregateMatchScores: jest.fn().mockResolvedValue([]),
    findMatchParticipants: jest.fn().mockResolvedValue([]),
  };
  const playerRepo = {
    findOne: jest.fn().mockResolvedValue({ id: 7, groupId: 3 }),
  };
  const dataSource = { getRepository: jest.fn().mockReturnValue(playerRepo) };
  const planService = { getGroupPlan: jest.fn().mockResolvedValue(plan) };
  const service = new LogService(
    logRepository as any,
    {} as any,
    dataSource as any,
    rankingsRepository as any,
    planService as any,
  );
  return {
    service,
    logRepository,
    rankingsRepository,
    planService,
    playerRepo,
  };
};

describe('LogService 무료 플랜 — 랭킹', () => {
  test('free면 시즌을 무시하고 하한을 걸고 locked를 싣는다', async () => {
    const { service, rankingsRepository } = makeService(FREE);
    const result = await service.getRankings(3, 42);
    expect(rankingsRepository.aggregateRankings).toHaveBeenCalledWith(
      3,
      undefined,
      SINCE,
    );
    expect(rankingsRepository.aggregateMatchScores).toHaveBeenCalledWith({
      groupId: 3,
      seasonId: undefined,
      since: SINCE,
    });
    expect(result.locked).toBe(true);
    expect(result.windowDays).toBe(30);
  });

  test('pro면 시즌 그대로, 하한 없음, locked=false', async () => {
    const { service, rankingsRepository } = makeService(PRO);
    const result = await service.getRankings(3, 42);
    expect(rankingsRepository.aggregateRankings).toHaveBeenCalledWith(
      3,
      42,
      null,
    );
    expect(result.locked).toBe(false);
  });
});

describe('LogService 무료 플랜 — 원본 로그', () => {
  test('선수 로그는 선수 소속 그룹의 플랜으로 자르고 시즌을 무시한다', async () => {
    const { service, logRepository, planService } = makeService(FREE);
    await service.getLogByPlayerId(7, 42);
    expect(planService.getGroupPlan).toHaveBeenCalledWith(3);
    expect(logRepository.findByPlayerId).toHaveBeenCalledWith(
      7,
      undefined,
      SINCE,
    );
  });

  test('pro 선수 로그는 시즌 그대로', async () => {
    const { service, logRepository } = makeService(PRO);
    await service.getLogByPlayerId(7, 42);
    expect(logRepository.findByPlayerId).toHaveBeenCalledWith(7, 42, null);
  });

  test('그룹 전체 로그·일자 목록에 하한을 건다', async () => {
    const { service, logRepository } = makeService(FREE);
    await service.getLogByGroupId(3);
    await service.getDailyDates(3);
    expect(logRepository.findByGroupId).toHaveBeenCalledWith(3, SINCE);
    expect(logRepository.findDailyDates).toHaveBeenCalledWith(3, SINCE);
  });

  test('하한 이전 날짜의 박스스코어·경기 목록은 조회하지 않고 빈 배열', async () => {
    const { service, logRepository } = makeService(FREE);
    expect(await service.getLogByDaily('2027-03-01', 3)).toEqual([]);
    expect(await service.getDailyGames('2027-03-01', 3)).toEqual([]);
    expect(logRepository.findByDaily).not.toHaveBeenCalled();
    expect(logRepository.findDailyLogsWithGame).not.toHaveBeenCalled();
  });

  test('하한 당일은 조회한다', async () => {
    const { service, logRepository } = makeService(FREE);
    await service.getDailyGames(SINCE, 3);
    expect(logRepository.findDailyLogsWithGame).toHaveBeenCalled();
  });
});

describe('trimToLeaders', () => {
  const player = (id: number, total: number, avg: number) => ({
    playerId: id,
    playerName: `p${id}`,
    number: null,
    totalCount: total,
    avgPerGame: avg,
    gamesPlayed: 1,
  });

  test('합계 상위 3명과 게임당 상위 3명의 합집합만 원래 순서대로 남긴다', () => {
    const item: RankingItem = {
      id: 1,
      name: '득점',
      value: 2,
      players: [
        player(1, 10, 1),
        player(2, 9, 9),
        player(3, 8, 1),
        player(4, 7, 8),
        player(5, 6, 7),
        player(6, 5, 0.5),
      ],
    };
    const [trimmed] = trimToLeaders([item]);
    expect(trimmed.players.map((p) => p.playerId)).toEqual([1, 2, 3, 4, 5]);
  });

  test('값이 0인 선수는 남기지 않는다', () => {
    const item: RankingItem = {
      id: 1,
      name: '파울',
      value: 0,
      players: [player(1, 0, 0), player(2, 1, 1)],
    };
    expect(trimToLeaders([item])[0].players.map((p) => p.playerId)).toEqual([
      2,
    ]);
  });
});
