import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Log } from 'src/entities/Log.entity';
import { InGamePlayer } from 'src/entities/InGamePlayer.entity';
import { AbilityRow, GamesPlayed } from 'src/modules/player/ability.types';
import { applySince } from 'src/common/since-filter';

@Injectable()
export class AbilityRepository {
  constructor(
    @InjectRepository(Log)
    private readonly logRepository: Repository<Log>,
  ) {}

  // 그룹 전체를 (선수 x logitem 이름)으로 집계. 삭제 게임은 제외하고 소프트 삭제 선수 기록은 포함한다.
  // seasonId가 없으면 전체(시즌 미지정 경기 포함)를 집계한다.
  async aggregateGroupAbility(
    groupId: number,
    seasonId?: number | null,
    since?: string | null,
  ): Promise<AbilityRow[]> {
    const query = this.logRepository
      .createQueryBuilder('log')
      .withDeleted()
      .innerJoin('log.logitem', 'logitem')
      .innerJoin('log.game', 'game')
      .innerJoin('log.player', 'player')
      .select('log.playerId', 'playerId')
      .addSelect('logitem.name', 'name')
      .addSelect('COUNT(*)', 'count')
      .addSelect('SUM(logitem.value)', 'valueSum')
      .where('log.groupId = :groupId', { groupId })
      .andWhere("game.status != 'DELETED'");

    if (seasonId !== undefined && seasonId !== null) {
      query.andWhere('game.seasonId = :seasonId', {
        seasonId: Number(seasonId),
      });
    }

    applySince(query, since);

    const rows = await query
      .groupBy('log.playerId')
      .addGroupBy('logitem.name')
      .getRawMany();

    return rows.map((r) => ({
      playerId: Number(r.playerId),
      name: r.name,
      count: Number(r.count),
      valueSum: Number(r.valueSum),
    }));
  }

  // 선수별 총 출전 게임 수. InGamePlayer 로스터 기준(기록 유무 무관), 삭제 게임은 제외하고 소프트 삭제 선수 기록은 포함한다.
  // seasonId가 없으면 전체(시즌 미지정 경기 포함)를 집계한다.
  async aggregateGamesPlayed(
    groupId: number,
    seasonId?: number | null,
    since?: string | null,
  ): Promise<GamesPlayed[]> {
    const query = this.logRepository.manager
      .createQueryBuilder(InGamePlayer, 'igp')
      .withDeleted()
      .innerJoin('igp.game', 'game')
      .innerJoin('igp.player', 'player')
      .select('igp.playerId', 'playerId')
      .addSelect('COUNT(DISTINCT igp.gameId)', 'gamesPlayed')
      .where('igp.groupId = :groupId', { groupId })
      .andWhere('igp.participated = true')
      .andWhere("game.status != 'DELETED'");

    if (seasonId !== undefined && seasonId !== null) {
      query.andWhere('game.seasonId = :seasonId', {
        seasonId: Number(seasonId),
      });
    }

    applySince(query, since);

    const rows = await query.groupBy('igp.playerId').getRawMany();

    return rows.map((r) => ({
      playerId: Number(r.playerId),
      gamesPlayed: Number(r.gamesPlayed),
    }));
  }
}
