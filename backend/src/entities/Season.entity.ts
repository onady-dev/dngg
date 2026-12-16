import {
  Column,
  Entity,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';

// 그룹이 직접 만드는 시즌. 경기 귀속은 생성 시점에 Group.currentSeasonId(없으면 그룹에서
// 가장 최근에 만든 시즌)를 스냅샷으로 복사해 결정되므로 시작/종료일 컬럼은 두지 않는다.
// (GameService.resolveSeasonId 참고)
@Entity()
@Unique(['groupId', 'name'])
export class Season {
  @PrimaryGeneratedColumn()
  id: number;

  @Column('int')
  groupId: number;

  @Column('varchar', { length: 30 })
  name: string;

  @Column('timestamp', { default: () => 'CURRENT_TIMESTAMP' })
  createdAt: Date;
}
