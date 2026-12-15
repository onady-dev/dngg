import { GroupRepository } from './group.repository';

describe('GroupRepository.findSelectableGroups', () => {
  test('휴면 그룹을 제외하고 삭제되지 않은 경기 수 내림차순으로 조회한다', async () => {
    const qb: Record<string, jest.Mock> = {};
    const chainMethods = [
      'select',
      'addSelect',
      'leftJoin',
      'where',
      'groupBy',
      'addGroupBy',
      'having',
      'orderBy',
      'addOrderBy',
    ];
    chainMethods.forEach((method) => {
      qb[method] = jest.fn().mockReturnValue(qb);
    });
    qb.getRawMany = jest.fn().mockResolvedValue([
      { id: '3', name: '많은경기', gameCount: '20' },
      { id: '7', name: '신규그룹', gameCount: '0' },
    ]);

    const innerRepository = {
      target: Object,
      manager: {},
      queryRunner: undefined,
      createQueryBuilder: jest.fn().mockReturnValue(qb),
    };
    const repository = new GroupRepository(innerRepository as any);

    await expect(repository.findSelectableGroups()).resolves.toEqual([
      { id: 3, name: '많은경기', gameCount: 20 },
      { id: 7, name: '신규그룹', gameCount: 0 },
    ]);

    expect(qb.leftJoin).toHaveBeenCalledWith(
      expect.anything(),
      'game',
      expect.stringContaining('game.status != :deletedStatus'),
      { deletedStatus: 'DELETED' },
    );
    expect(qb.having).toHaveBeenCalledWith(
      expect.stringContaining(
        "MAX(game.date) > CURRENT_DATE - INTERVAL '3 months'",
      ),
    );
    expect(qb.orderBy).toHaveBeenCalledWith('COUNT(game.id)', 'DESC');
  });
});
