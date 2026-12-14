import { LogRepository } from './log.repository';

describe('LogRepository.findByPlayerId', () => {
  test('선수 상세 기록은 선택 시즌의 완료 경기만 조회한다', async () => {
    const inner = { find: jest.fn().mockResolvedValue([]) };
    const repository = new LogRepository(inner as any);

    await repository.findByPlayerId(7, 42);

    expect(inner.find).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          playerId: 7,
          game: { status: 'FINISHED', seasonId: 42 },
        },
      }),
    );
  });
});
