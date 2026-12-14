import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Log } from 'src/entities/Log.entity';
import { RankingAggRow } from 'src/modules/log/rankings.types';

@Injectable()
export class RankingsRepository {
  constructor(
    @InjectRepository(Log)
    private readonly logRepository: Repository<Log>,
  ) {}

  // (선수 x 기록항목) 집계. 완료 경기만 포함하고 소프트 삭제 선수 기록은 포함한다.
  // seasonId가 없으면 전체(시즌 미지정 경기 포함)를 집계한다.
  async aggregateRankings(
    groupId: number,
    seasonId?: number | null,
  ): Promise<RankingAggRow[]> {
    const query = this.logRepository
      .createQueryBuilder('log')
      .withDeleted()
      .innerJoin('log.logitem', 'logitem')
      .innerJoin('log.game', 'game')
      .innerJoin('log.player', 'player')
      .select('log.playerId', 'playerId')
      .addSelect('player.name', 'playerName')
      .addSelect('player.backnumber', 'backnumber')
      .addSelect('logitem.id', 'logitemId')
      .addSelect('logitem.name', 'logitemName')
      .addSelect('logitem.value', 'logitemValue')
      .addSelect('COUNT(*)', 'count')
      .addSelect('SUM(logitem.value)', 'valueSum')
      .where('log.groupId = :groupId', { groupId: Number(groupId) })
      .andWhere("game.status = 'FINISHED'");

    if (seasonId !== undefined && seasonId !== null) {
      query.andWhere('game.seasonId = :seasonId', {
        seasonId: Number(seasonId),
      });
    }

    const rows = await query
      .groupBy('log.playerId')
      .addGroupBy('player.name')
      .addGroupBy('player.backnumber')
      .addGroupBy('logitem.id')
      .addGroupBy('logitem.name')
      .addGroupBy('logitem.value')
      .orderBy('logitem.id', 'ASC')
      .getRawMany();

    return rows.map((r) => ({
      playerId: Number(r.playerId),
      playerName: r.playerName,
      backnumber: r.backnumber ?? null,
      logitemId: Number(r.logitemId),
      logitemName: r.logitemName,
      logitemValue: Number(r.logitemValue),
      count: Number(r.count),
      valueSum: Number(r.valueSum),
    }));
  }

  // 실제 로그가 하나 이상 있는 완료 경기만 출전 경기로 센다.
  async aggregateLoggedGamesPlayed(
    groupId: number,
    seasonId?: number | null,
  ): Promise<{ playerId: number; gamesPlayed: number }[]> {
    const query = this.logRepository
      .createQueryBuilder('log')
      .innerJoin('log.game', 'game')
      .select('log.playerId', 'playerId')
      .addSelect('COUNT(DISTINCT log.gameId)', 'gamesPlayed')
      .where('log.groupId = :groupId', { groupId: Number(groupId) })
      .andWhere("game.status = 'FINISHED'");

    if (seasonId !== undefined && seasonId !== null) {
      query.andWhere('game.seasonId = :seasonId', {
        seasonId: Number(seasonId),
      });
    }

    const rows = await query.groupBy('log.playerId').getRawMany();
    return rows.map((row) => ({
      playerId: Number(row.playerId),
      gamesPlayed: Number(row.gamesPlayed),
    }));
  }
}
