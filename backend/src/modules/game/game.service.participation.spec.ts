import { HttpException } from '@nestjs/common';
import { GameService } from './game.service';

const makeService = (options?: {
  status?: 'IN_PROGRESS' | 'FINISHED';
  logCount?: number;
  affected?: number;
}) => {
  const gameRepository = {
    findOne: jest.fn().mockResolvedValue({
      id: 10,
      groupId: 7,
      status: options?.status ?? 'IN_PROGRESS',
    }),
  };
  const repository = {
    count: jest.fn().mockResolvedValue(options?.logCount ?? 0),
    update: jest.fn().mockResolvedValue({ affected: options?.affected ?? 1 }),
  };
  const dataSource = {
    getRepository: jest.fn().mockReturnValue(repository),
  };
  const service = new GameService(
    gameRepository as any,
    {} as any,
    {} as any,
    dataSource as any,
  );
  return { service, repository };
};

describe('GameService.updatePlayerParticipation', () => {
  test('진행 중 경기의 실제 출전 여부를 변경한다', async () => {
    const { service, repository } = makeService();

    await expect(
      service.updatePlayerParticipation(10, 100, true, 7),
    ).resolves.toEqual({ gameId: 10, playerId: 100, participated: true });
    expect(repository.update).toHaveBeenCalledWith(
      { groupId: 7, gameId: 10, playerId: 100, active: true },
      { participated: true },
    );
  });

  test('기록이 있는 선수는 미출전으로 되돌릴 수 없다', async () => {
    const { service, repository } = makeService({ logCount: 1 });

    await expect(
      service.updatePlayerParticipation(10, 100, false, 7),
    ).rejects.toBeInstanceOf(HttpException);
    expect(repository.update).not.toHaveBeenCalled();
  });

  test('완료 경기의 출전 여부는 변경하지 않는다', async () => {
    const { service, repository } = makeService({ status: 'FINISHED' });

    await expect(
      service.updatePlayerParticipation(10, 100, true, 7),
    ).rejects.toBeInstanceOf(HttpException);
    expect(repository.update).not.toHaveBeenCalled();
  });
});
