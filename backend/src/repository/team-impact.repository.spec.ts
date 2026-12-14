import { TeamImpactRepository } from './team-impact.repository';

const createRepository = () => {
  const qb: any = {
    innerJoin: jest.fn(() => qb),
    select: jest.fn(() => qb),
    addSelect: jest.fn(() => qb),
    where: jest.fn(() => qb),
    andWhere: jest.fn(() => qb),
    getRawMany: jest.fn().mockResolvedValue([]),
  };
  const logRepository = {
    manager: { createQueryBuilder: jest.fn(() => qb) },
  };
  return {
    repository: new TeamImpactRepository(logRepository as any),
    qb,
  };
};

describe('TeamImpactRepository.findFinishedGames', () => {
  test('participated 플래그 대신 실제 로그 존재 여부로 출전을 판정한다', async () => {
    const { repository, qb } = createRepository();

    await repository.findFinishedGames(7);

    expect(qb.andWhere).toHaveBeenCalledWith("game.status = 'FINISHED'");
    expect(qb.andWhere).toHaveBeenCalledWith(
      expect.stringContaining('EXISTS (SELECT 1 FROM log player_log'),
    );
    expect(qb.andWhere).not.toHaveBeenCalledWith('igp.participated = true');
  });
});
