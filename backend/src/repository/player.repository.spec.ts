import { PlayerRepository } from './player.repository';

const createRepository = () => {
  const inner: any = {
    target: {},
    manager: {},
    queryRunner: undefined,
    find: jest.fn(),
    findOne: jest.fn(),
    softDelete: jest.fn(),
    delete: jest.fn(),
  };
  return { repository: new PlayerRepository(inner), inner };
};

describe('PlayerRepository', () => {
  test('그룹 선수 목록에는 활성 선수만 조회한다', async () => {
    const { repository, inner } = createRepository();

    await repository.findByGroupId(7);

    expect(inner.find).toHaveBeenCalledWith({ where: { groupId: 7 } });
  });

  test('선수 상세 기록 조회에는 소프트 삭제된 선수도 포함한다', async () => {
    const { repository, inner } = createRepository();

    await repository.findById(10);

    expect(inner.findOne).toHaveBeenCalledWith({
      where: { id: 10 },
      withDeleted: true,
    });
  });

  test('수정과 삭제 검증용 조회는 활성 선수만 찾는다', async () => {
    const { repository, inner } = createRepository();

    await repository.findActiveById(10);

    expect(inner.findOne).toHaveBeenCalledWith({ where: { id: 10 } });
  });

  test('선수 삭제 시 행을 지우지 않고 softDelete를 실행한다', async () => {
    const { repository, inner } = createRepository();

    await repository.deletePlayer(10);

    expect(inner.softDelete).toHaveBeenCalledWith(10);
    expect(inner.delete).not.toHaveBeenCalled();
  });
});
