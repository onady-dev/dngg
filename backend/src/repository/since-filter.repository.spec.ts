import { MoreThanOrEqual } from 'typeorm';
import { RankingsRepository } from './rankings.repository';
import { TeamImpactRepository } from './team-impact.repository';
import { AbilityRepository } from './ability.repository';
import { LogRepository } from './log.repository';
import { applySince } from 'src/common/since-filter';

// 무료 플랜 하한(since)이 각 집계 쿼리에 걸리는지, 없으면 기존 쿼리 그대로인지 검증한다.
const SINCE = '2027-03-02';
const SINCE_WHERE = ['game.date >= :since', { since: SINCE }];

const makeQb = () => {
  const qb: any = {};
  for (const m of [
    'withDeleted',
    'innerJoin',
    'select',
    'addSelect',
    'where',
    'andWhere',
    'groupBy',
    'addGroupBy',
    'orderBy',
  ]) {
    qb[m] = jest.fn(() => qb);
  }
  qb.getRawMany = jest.fn().mockResolvedValue([]);
  return qb;
};

const makeInner = (qb: any) => ({
  createQueryBuilder: jest.fn(() => qb),
  manager: { createQueryBuilder: jest.fn(() => qb) },
});

describe('applySince', () => {
  test('since가 없으면 쿼리를 바꾸지 않는다', () => {
    const qb = makeQb();
    applySince(qb, null);
    applySince(qb, undefined);
    expect(qb.andWhere).not.toHaveBeenCalled();
  });

  test('컬럼을 지정할 수 있다', () => {
    const qb = makeQb();
    applySince(qb, SINCE, 'CAST(log."createdAt" AS DATE)');
    expect(qb.andWhere).toHaveBeenCalledWith(
      'CAST(log."createdAt" AS DATE) >= :since',
      { since: SINCE },
    );
  });
});

describe('since 하한 — 랭킹', () => {
  test.each([
    [
      'aggregateRankings',
      (r: RankingsRepository) => r.aggregateRankings(1, null, SINCE),
    ],
    [
      'aggregateLoggedGamesPlayed',
      (r: RankingsRepository) => r.aggregateLoggedGamesPlayed(1, null, SINCE),
    ],
    [
      'aggregateMatchScores',
      (r: RankingsRepository) =>
        r.aggregateMatchScores({ groupId: 1, since: SINCE }),
    ],
    [
      'findMatchParticipants',
      (r: RankingsRepository) =>
        r.findMatchParticipants({ groupId: 1, since: SINCE }),
    ],
  ])('%s', async (_name, call) => {
    const qb = makeQb();
    await call(new RankingsRepository(makeInner(qb) as any));
    expect(qb.andWhere).toHaveBeenCalledWith(...SINCE_WHERE);
  });

  test('since가 없으면 날짜 조건이 없다', async () => {
    const qb = makeQb();
    await new RankingsRepository(makeInner(qb) as any).aggregateRankings(1);
    expect(qb.andWhere).not.toHaveBeenCalledWith(...SINCE_WHERE);
  });
});

describe('since 하한 — 팀 임팩트·능력치', () => {
  test('findFinishedGames', async () => {
    const qb = makeQb();
    await new TeamImpactRepository(makeInner(qb) as any).findFinishedGames(
      7,
      null,
      SINCE,
    );
    expect(qb.andWhere).toHaveBeenCalledWith(...SINCE_WHERE);
  });

  test('findGroupFinishedParticipants', async () => {
    const qb = makeQb();
    await new TeamImpactRepository(
      makeInner(qb) as any,
    ).findGroupFinishedParticipants(1, null, SINCE);
    expect(qb.andWhere).toHaveBeenCalledWith(...SINCE_WHERE);
  });

  test('aggregateGroupAbility·aggregateGamesPlayed', async () => {
    const qb = makeQb();
    const repo = new AbilityRepository(makeInner(qb) as any);
    await repo.aggregateGroupAbility(1, null, SINCE);
    await repo.aggregateGamesPlayed(1, null, SINCE);
    expect(
      qb.andWhere.mock.calls.filter((c: unknown[]) => c[0] === SINCE_WHERE[0]),
    ).toHaveLength(2);
  });
});

describe('since 하한 — 원본 로그', () => {
  test('findByPlayerId는 경기 날짜 하한을 건다', async () => {
    const inner = { find: jest.fn().mockResolvedValue([]) };
    await new LogRepository(inner as any).findByPlayerId(7, undefined, SINCE);
    expect(inner.find).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          playerId: 7,
          game: { status: 'FINISHED', date: MoreThanOrEqual(SINCE) },
        },
      }),
    );
  });

  test('findByGroupId는 since가 있을 때만 경기 날짜 조건을 건다', async () => {
    const inner = { find: jest.fn().mockResolvedValue([]) };
    const repo = new LogRepository(inner as any);
    await repo.findByGroupId(1);
    expect(inner.find.mock.calls[0][0].where).toEqual({ groupId: 1 });
    await repo.findByGroupId(1, SINCE);
    expect(inner.find.mock.calls[1][0].where).toEqual({
      groupId: 1,
      game: { date: MoreThanOrEqual(SINCE) },
    });
  });

  test('findDailyDates는 일자 목록과 같은 CAST 기준으로 자른다', async () => {
    const qb = makeQb();
    await new LogRepository(makeInner(qb) as any).findDailyDates(1, SINCE);
    expect(qb.andWhere).toHaveBeenCalledWith(
      'CAST(log."createdAt" AS DATE) >= :since',
      { since: SINCE },
    );
  });
});
