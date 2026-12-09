import { InGamePlayer } from 'src/entities/InGamePlayer.entity';
import { TeamPlayer } from 'src/entities/TeamPlayer.entity';
import { TeamService } from './team.service';

describe('TeamService 진행 중 경기 명단 동기화', () => {
  test('팀에 추가한 선수를 진행 중 경기에는 미출전 상태로 추가한다', async () => {
    const teamRepository = {
      findById: jest.fn().mockResolvedValue({ id: 5, groupId: 7, name: 'A' }),
      findByGroupId: jest.fn().mockResolvedValue([
        { id: 5, groupId: 7, name: 'A', teamPlayers: [] },
      ]),
      updateTeamName: jest.fn(),
    };
    const teamPlayerRepository = {
      deleteByGroupIdAndPlayerIds: jest.fn(),
      deleteByTeamId: jest.fn(),
      saveTeamPlayer: jest.fn(),
    };
    const queryBuilder = {
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue([
        {
          id: 10,
          groupId: 7,
          status: 'IN_PROGRESS',
          homeTeamId: 5,
          homeTeamName: 'A',
          awayTeamId: 6,
          awayTeamName: 'B',
        },
      ]),
    };
    const manager = {
      createQueryBuilder: jest.fn().mockReturnValue(queryBuilder),
      find: jest.fn().mockImplementation((entity) => {
        if (entity === TeamPlayer) {
          return Promise.resolve([
            { teamId: 5, groupId: 7, playerId: 1 },
            { teamId: 5, groupId: 7, playerId: 2 },
          ]);
        }
        if (entity === InGamePlayer) {
          return Promise.resolve([
            {
              groupId: 7,
              gameId: 10,
              playerId: 1,
              team: 'home',
              active: true,
              participated: true,
            },
          ]);
        }
        return Promise.resolve([]);
      }),
      save: jest.fn().mockImplementation((_entity, value) => Promise.resolve(value)),
    };
    const queryRunner = {
      manager,
      connect: jest.fn(),
      startTransaction: jest.fn(),
      commitTransaction: jest.fn(),
      rollbackTransaction: jest.fn(),
      release: jest.fn(),
    };
    const dataSource = {
      createQueryRunner: jest.fn().mockReturnValue(queryRunner),
    };
    const service = new TeamService(
      teamRepository as any,
      teamPlayerRepository as any,
      {} as any,
      dataSource as any,
    );

    await service.updateTeam(5, { groupId: 7, playerIds: [1, 2] });

    expect(manager.save).toHaveBeenCalledWith(
      InGamePlayer,
      expect.objectContaining({
        groupId: 7,
        gameId: 10,
        playerId: 2,
        team: 'home',
        active: true,
        participated: false,
      }),
    );
    expect(queryRunner.commitTransaction).toHaveBeenCalled();
  });
});
