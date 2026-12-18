import { ForbiddenException } from '@nestjs/common';
import { GameService } from './game.service';
import { AppSetting } from '../../entities/AppSetting.entity';

// saveGameAndLogs 게이팅 경로만 검증. 소유권/저장 로직은 group-access.spec에서 커버.
const OWN_GROUP = 1;

const makeDto = (overrides: any = {}) => ({
  groupId: OWN_GROUP,
  homeTeamName: 'home',
  awayTeamName: 'away',
  homePlayers: [],
  awayPlayers: [],
  logs: [],
  ...overrides,
});

// queryRunner.manager를 제어 가능한 스텁으로 구성한다.
const makeService = (opts: {
  activeSubCount: number;
  incrementAffected: number;
}) => {
  // 카운터 원자적 증가 QB의 execute — 개별 참조로 노출해 호출 여부를 단언한다.
  const counterUpdateExecute = jest
    .fn()
    .mockResolvedValue({ affected: opts.incrementAffected });
  const manager = {
    // 유료화 시작 여부(AppSetting) 조회 — 기본은 "시작됨" 행을 반환해
    // 기존 게이팅 테스트들의 전제(유료화 시작 후)를 유지한다.
    findOne: jest.fn().mockImplementation((entity: any) =>
      entity === AppSetting
        ? Promise.resolve({
            key: 'monetizationStartedAt',
            value: '2026-07-15T00:00:00.000Z',
          })
        : Promise.resolve(null),
    ),
    // 구독 존재 여부 count
    count: jest.fn().mockResolvedValue(opts.activeSubCount),
    // 원자적 UPDATE ... WHERE freeGamesUsed < limit
    createQueryBuilder: jest.fn().mockReturnValue({
      update: jest.fn().mockReturnThis(),
      set: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      execute: counterUpdateExecute,
    }),
    getRepository: jest.fn().mockReturnValue({
      findOne: jest.fn().mockResolvedValue({ id: 55 }),
    }),
  };
  const queryRunner = {
    connect: jest.fn(),
    startTransaction: jest.fn(),
    commitTransaction: jest.fn(),
    rollbackTransaction: jest.fn(),
    release: jest.fn(),
    manager,
  };
  const dataSource = {
    createQueryRunner: jest.fn().mockReturnValue(queryRunner),
    getRepository: jest.fn().mockReturnValue({
      count: jest.fn().mockResolvedValue(1), // assertIdsInGroup 통과용 (id 없음이면 no-op)
    }),
  };
  const gameRepository = {
    findOne: jest.fn().mockResolvedValue({ id: 55, groupId: OWN_GROUP }),
    saveGame: jest.fn().mockResolvedValue({ id: 55 }),
  };
  const inGamePlayersRepository = {
    emptyInGamePlayers: jest.fn(),
    saveInGamePlayers: jest.fn(),
  };
  const logRepository = { emptyLog: jest.fn(), saveLog: jest.fn() };
  const service = new GameService(
    gameRepository as any,
    inGamePlayersRepository as any,
    logRepository as any,
    dataSource as any,
  );
  return { service, queryRunner, manager, counterUpdateExecute };
};

// 2026-12 수익구조 개편: 경기 수 무료 한도(402)를 제거했다.
// 유료화 시작 여부·구독 유무와 무관하게 경기 생성은 막히지 않아야 한다.
describe('GameService 경기 생성 — 무료 한도 없음', () => {
  test('유료화 시작 후 구독이 없어도 신규 생성이 통과하고 카운터를 건드리지 않는다', async () => {
    const { service, queryRunner, manager, counterUpdateExecute } = makeService({
      activeSubCount: 0,
      incrementAffected: 0,
    });
    await service.saveGameAndLogs(makeDto(), OWN_GROUP);
    expect(queryRunner.commitTransaction).toHaveBeenCalled();
    expect(queryRunner.rollbackTransaction).not.toHaveBeenCalled();
    expect(manager.count).not.toHaveBeenCalled();
    expect(counterUpdateExecute).not.toHaveBeenCalled();
  });

  test('신규 생성 시 dto.groupId가 토큰 groupId와 다르면 403', async () => {
    const { service } = makeService({
      activeSubCount: 0,
      incrementAffected: 1,
    });
    await expect(
      service.saveGameAndLogs(makeDto({ groupId: 2 }), OWN_GROUP),
    ).rejects.toThrow(ForbiddenException);
  });

  test('기존 게임 수정(dto.id 있음)도 통과한다', async () => {
    const { service, queryRunner } = makeService({
      activeSubCount: 0,
      incrementAffected: 0,
    });
    await service.saveGameAndLogs(makeDto({ id: 55 }), OWN_GROUP);
    expect(queryRunner.commitTransaction).toHaveBeenCalled();
  });
});
