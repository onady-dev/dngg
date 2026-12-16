import { ForbiddenException, HttpException } from '@nestjs/common';
import { LogService } from './log.service';

const OWN_GROUP = 1;
const OTHER_GROUP = 2;
const GAME_ID = 10;

const createService = ({
  gameGroupId = OWN_GROUP,
  rosterPlayer = { participated: true, active: true } as object | null,
  ownedIdCount = 1,
} = {}) => {
  const existing = {
    id: 7,
    groupId: OWN_GROUP,
    gameId: GAME_ID,
    playerId: 100,
    logitemId: 200,
    sequence: 3,
    quarter: 2,
  };
  const logRepository = {
    findLogById: jest.fn().mockResolvedValue(existing),
    updateLog: jest.fn().mockResolvedValue(undefined),
  };
  const gameRepository = {
    findOne: jest.fn().mockResolvedValue({ id: GAME_ID, groupId: gameGroupId }),
  };
  const repo = {
    count: jest.fn().mockResolvedValue(ownedIdCount),
    findOne: jest.fn().mockResolvedValue(rosterPlayer),
    update: jest.fn().mockResolvedValue({ affected: 1 }),
  };
  const dataSource = { getRepository: jest.fn().mockReturnValue(repo) };
  const service = new LogService(
    logRepository as any,
    gameRepository as any,
    dataSource as any,
    {} as any,
  );
  return { service, logRepository, repo };
};

describe('LogService.updateLog', () => {
  test('선수와 항목을 바꾸고 순번·쿼터는 유지한다', async () => {
    const { service, logRepository } = createService();

    const result = await service.updateLog(
      7,
      { playerId: 101, logitemId: 201 },
      OWN_GROUP,
    );

    expect(logRepository.updateLog).toHaveBeenCalledWith(7, {
      playerId: 101,
      logitemId: 201,
    });
    expect(result).toMatchObject({ playerId: 101, logitemId: 201, sequence: 3, quarter: 2 });
  });

  test('다른 그룹의 경기 기록이면 ForbiddenException을 던진다', async () => {
    const { service, logRepository } = createService({ gameGroupId: OTHER_GROUP });

    await expect(
      service.updateLog(7, { logitemId: 201 }, OWN_GROUP),
    ).rejects.toThrow(ForbiddenException);
    expect(logRepository.updateLog).not.toHaveBeenCalled();
  });

  test('경기 명단에 없는 선수로는 바꿀 수 없다', async () => {
    const { service, logRepository } = createService({ rosterPlayer: null });

    await expect(
      service.updateLog(7, { playerId: 999 }, OWN_GROUP),
    ).rejects.toThrow(HttpException);
    expect(logRepository.updateLog).not.toHaveBeenCalled();
  });

  test('미출전 선수로 바꾸면 출전 처리한다', async () => {
    const { service, repo } = createService({
      rosterPlayer: { participated: false, active: true },
    });

    await service.updateLog(7, { playerId: 101 }, OWN_GROUP);

    expect(repo.update).toHaveBeenCalledWith(
      { groupId: OWN_GROUP, gameId: GAME_ID, playerId: 101 },
      { participated: true },
    );
  });

  test('다른 그룹의 기록 항목으로는 바꿀 수 없다', async () => {
    const { service, logRepository } = createService({ ownedIdCount: 0 });

    await expect(
      service.updateLog(7, { logitemId: 999 }, OWN_GROUP),
    ).rejects.toThrow(ForbiddenException);
    expect(logRepository.updateLog).not.toHaveBeenCalled();
  });

  test('기록이 없으면 404를 던진다', async () => {
    const { service, logRepository } = createService();
    logRepository.findLogById.mockResolvedValue(null);

    await expect(service.updateLog(7, { logitemId: 201 }, OWN_GROUP)).rejects.toMatchObject({
      status: 404,
    });
  });
});
