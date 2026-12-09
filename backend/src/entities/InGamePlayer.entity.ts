import { Column, Entity, JoinColumn, ManyToOne } from "typeorm";
import { Game } from "./Game.entity";
import { Player } from "./Player.entity";
@Entity()
export class InGamePlayer {
  @Column('int', {
    primary: true,
  })
  groupId: number;
  @Column('int', {
    primary: true,
  })
  gameId: number;
  @Column('int', {
    primary: true,
  })
  playerId: number;
  @Column('varchar', { length: 10 })
  team: string;
  // The game roster and actual participation are intentionally separate.
  // Existing rows default to true so deploying this column does not rewrite
  // historical per-game averages.
  @Column('boolean', { default: true })
  participated: boolean;
  @Column('boolean', { default: true })
  active: boolean;
  
  @ManyToOne(() => Game, (game) => game.inGamePlayers)
  game: Game;
  @ManyToOne(() => Player, (player) => player.inGamePlayers, {
    nullable: true,
    createForeignKeyConstraints: false,
  })
  @JoinColumn({ name: 'playerId', referencedColumnName: 'id' })
  player: Player | null;
}

