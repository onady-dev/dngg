import { RankingsRepository } from './rankings.repository';

// 실제 DB 없이 쿼리 빌더 호출만 검증한다 (log.repository.daily.spec.ts 패턴).
const createRepository = () => {
  const qb: any = {
    withDeleted: jest.fn(() => qb),
    innerJoin: jest.fn(() => qb),
    select: jest.fn(() => qb),
    addSelect: jest.fn(() => qb),
    where: jest.fn(() => qb),
    andWhere: jest.fn(() => qb),
    groupBy: jest.fn(() => qb),
    addGroupBy: jest.fn(() => qb),
    orderBy: jest.fn(() => qb),
    getRawMany: jest.fn().mockResolvedValue([]),
  };
  const inner = { createQueryBuilder: jest.fn(() => qb) };
  const repository = new RankingsRepository(inner as any);
  return { repository, qb };
};

describe('RankingsRepository.aggregateRankings', () => {
  test('완료된 경기만 집계한다', async () => {
    const { repository, qb } = createRepository();

    await repository.aggregateRankings(1);

    expect(qb.andWhere).toHaveBeenCalledWith("game.status = 'FINISHED'");
  });

  test('출전 경기 수는 실제 로그가 있는 완료 경기의 distinct 개수로 집계한다', async () => {
    const { repository, qb } = createRepository();
    qb.getRawMany.mockResolvedValue([{ playerId: '3', gamesPlayed: '2' }]);

    const result = await repository.aggregateLoggedGamesPlayed(1);

    expect(qb.addSelect).toHaveBeenCalledWith(
      'COUNT(DISTINCT log.gameId)',
      'gamesPlayed',
    );
    expect(qb.andWhere).toHaveBeenCalledWith("game.status = 'FINISHED'");
    expect(result).toEqual([{ playerId: 3, gamesPlayed: 2 }]);
  });

  test('seasonId를 주면 시즌 조건을 추가한다', async () => {
    const { repository, qb } = createRepository();

    await repository.aggregateRankings(1, 42);

    expect(qb.andWhere).toHaveBeenCalledWith('game.seasonId = :seasonId', {
      seasonId: 42,
    });
  });

  test('seasonId가 없으면 시즌 조건을 넣지 않는다 (전체 조회)', async () => {
    const { repository, qb } = createRepository();

    await repository.aggregateRankings(1);

    const seasonCalls = qb.andWhere.mock.calls.filter(
      (c: any[]) => typeof c[0] === 'string' && c[0].includes('seasonId'),
    );
    expect(seasonCalls).toHaveLength(0);
  });

  test('삭제 처리(소프트 삭제)된 선수는 랭킹에서 제외한다', async () => {
    const { repository, qb } = createRepository();

    await repository.aggregateRankings(1);

    expect(qb.innerJoin).toHaveBeenCalledWith('log.player', 'player');
    expect(qb.andWhere).toHaveBeenCalledWith('player.deletedAt IS NULL');
  });

  test('logitem.id 오름차순으로 정렬해 카드 순서를 고정한다', async () => {
    const { repository, qb } = createRepository();

    await repository.aggregateRankings(1);

    expect(qb.orderBy).toHaveBeenCalledWith('logitem.id', 'ASC');

    const lastGroupByOrder = Math.max(
      ...qb.groupBy.mock.invocationCallOrder,
      ...qb.addGroupBy.mock.invocationCallOrder,
    );
    const orderByOrder = qb.orderBy.mock.invocationCallOrder[0];
    expect(orderByOrder).toBeGreaterThan(lastGroupByOrder);
  });

  test('raw 결과를 숫자 타입으로 변환해 반환한다', async () => {
    const { repository, qb } = createRepository();
    qb.getRawMany.mockResolvedValue([
      {
        playerId: '3',
        playerName: '선수',
        backnumber: '7',
        logitemId: '1',
        logitemName: '3점',
        logitemValue: '3',
        count: '2',
        valueSum: '6',
      },
    ]);

    const rows = await repository.aggregateRankings(1);

    expect(rows[0]).toEqual({
      playerId: 3,
      playerName: '선수',
      backnumber: '7',
      logitemId: 1,
      logitemName: '3점',
      logitemValue: 3,
      count: 2,
      valueSum: 6,
    });
  });
});

describe('RankingsRepository 승점 집계', () => {
  test('경기·팀별 스코어는 완료 경기만, 하드 삭제 선수 로그를 빼고 합산한다', async () => {
    const { repository, qb } = createRepository();
    qb.getRawMany.mockResolvedValue([
      { gameId: '10', team: 'home', score: '12' },
    ]);

    const rows = await repository.aggregateMatchScores({
      groupId: 1,
      seasonId: 4,
    });

    expect(qb.withDeleted).toHaveBeenCalled();
    expect(qb.innerJoin).toHaveBeenCalledWith('log.player', 'player');
    expect(qb.andWhere).toHaveBeenCalledWith("game.status = 'FINISHED'");
    expect(qb.andWhere).toHaveBeenCalledWith('game.seasonId = :seasonId', {
      seasonId: 4,
    });
    expect(rows).toEqual([{ gameId: 10, team: 'home', score: 12 }]);
  });

  test('gameIds를 주면 해당 경기로 좁히고, 빈 배열이면 쿼리하지 않는다', async () => {
    const { repository, qb } = createRepository();

    await repository.findMatchParticipants({ groupId: 1, gameIds: [3, 4] });
    expect(qb.andWhere).toHaveBeenCalledWith('log.gameId IN (:...gameIds)', {
      gameIds: [3, 4],
    });

    qb.getRawMany.mockClear();
    expect(
      await repository.findMatchParticipants({ groupId: 1, gameIds: [] }),
    ).toEqual([]);
    expect(qb.getRawMany).not.toHaveBeenCalled();
  });
});
