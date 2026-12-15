import { InjectRepository } from '@nestjs/typeorm';
import { Game } from 'src/entities/Game.entity';
import { Group } from 'src/entities/Group.entity';
import { Repository } from 'typeorm';

export interface SelectableGroup {
  id: number;
  name: string;
  gameCount: number;
}

export class GroupRepository extends Repository<Group> {
  constructor(
    @InjectRepository(Group)
    private groupRepository: Repository<Group>,
  ) {
    super(
      groupRepository.target,
      groupRepository.manager,
      groupRepository.queryRunner,
    );
  }

  async findByName(name: string): Promise<Group | null> {
    return this.groupRepository.findOne({
      where: {
        name,
        isDeleted: false,
      },
    });
  }

  async createGroup(group: Group): Promise<Group> {
    return this.groupRepository.save(group);
  }

  async updateGroup(group: Group): Promise<Group> {
    return this.groupRepository.save(group);
  }

  async findAll(): Promise<Group[]> {
    return this.groupRepository.find({
      where: {
        isDeleted: false,
      },
    });
  }

  /**
   * 공개 그룹 선택기에 노출할 그룹을 반환한다.
   *
   * - 삭제된 경기는 활동 여부와 경기 수에 포함하지 않는다.
   * - 마지막 경기일이 정확히 3개월 전이거나 그보다 오래된 그룹은 휴면 처리한다.
   * - 경기 이력이 없는 신규 그룹은 첫 경기를 만들 수 있도록 노출한다.
   * - 그룹이 많아져도 자주 쓰이는 그룹이 먼저 보이도록 경기 수 내림차순으로 정렬한다.
   */
  async findSelectableGroups(): Promise<SelectableGroup[]> {
    const rows = await this.groupRepository
      .createQueryBuilder('g')
      .select('g.id', 'id')
      .addSelect('g.name', 'name')
      .addSelect('COUNT(game.id)', 'gameCount')
      .leftJoin(
        Game,
        'game',
        'game."groupId" = g.id AND game.status != :deletedStatus',
        { deletedStatus: 'DELETED' },
      )
      .where('g."isDeleted" = :isDeleted', { isDeleted: false })
      .groupBy('g.id')
      .addGroupBy('g.name')
      .having(
        "COUNT(game.id) = 0 OR MAX(game.date) > CURRENT_DATE - INTERVAL '3 months'",
      )
      .orderBy('COUNT(game.id)', 'DESC')
      .addOrderBy('g.name', 'ASC')
      .getRawMany<{
        id: string | number;
        name: string;
        gameCount: string | number;
      }>();

    return rows.map(({ id, name, gameCount }) => ({
      id: Number(id),
      name,
      gameCount: Number(gameCount),
    }));
  }

  async softDeleteById(id: number): Promise<void> {
    await this.groupRepository.update(id, { isDeleted: true });
  }
}
