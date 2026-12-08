import {
  Column,
  DeleteDateColumn,
  Entity,
  Index,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { InGamePlayer } from './InGamePlayer.entity';
import { Log } from './Log.entity';

@Entity()
@Index('IDX_player_active_group_name', ['groupId', 'name'], {
  unique: true,
  where: '"deletedAt" IS NULL',
})
export class Player {
  @PrimaryGeneratedColumn()
  id: number;
  @Column('int')
  groupId: number;
  @Column('varchar', { length: 20 })
  name: string;
  @Column('varchar', { length: 20, nullable: true })
  backnumber: string;

  @DeleteDateColumn({ type: 'timestamp', nullable: true })
  deletedAt: Date | null;

  @OneToMany(() => InGamePlayer, (inGamePlayers) => inGamePlayers.player)
  inGamePlayers: InGamePlayer[];
  @OneToMany(() => Log, (log) => log.player)
  logs: Log[];
}
