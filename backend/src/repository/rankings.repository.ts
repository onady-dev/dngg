import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, SelectQueryBuilder } from 'typeorm';
import { Log } from 'src/entities/Log.entity';
import { InGamePlayer } from 'src/entities/InGamePlayer.entity';
import { RankingAggRow } from 'src/modules/log/rankings.types';
import { MatchParticipant, MatchTeamScore } from 'src/common/match-points';
import { applySince } from 'src/common/since-filter';

// 승점 집계 범위. gameIds를 주면 해당 경기로 좁힌다(daily).
export interface MatchFilter {
  groupId: number;
  seasonId?: number | null;
  gameIds?: number[];
  // 무료 플랜 조회 하한 (game.date >= since)
  since?: string | null;
}

@Injectable()
export class RankingsRepository {
  constructor(
    @InjectRepository(Log)
    private readonly logRepository: Repository<Log>,
  ) {}

  // (선수 x 기록항목) 집계. 완료 경기만 포함하고 소프트 삭제(삭제 처리)된 선수는 랭킹에서 뺀다.
  // 랭킹 카드(승점·공헌도·득점·기록 항목)는 모두 이 행에서 선수 목록을 만들므로 여기서
  // 제외하면 전 카드에서 사라진다. 팀 스코어·승패 판정(aggregateMatchScores)은 삭제 선수
  // 로그를 계속 포함하므로 남은 선수들의 승점은 바뀌지 않는다.
  // seasonId가 없으면 전체(시즌 미지정 경기 포함)를 집계한다.
  async aggregateRankings(
    groupId: number,
    seasonId?: number | null,
    since?: string | null,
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
      .andWhere("game.status = 'FINISHED'")
      // withDeleted()가 조인 대상의 소프트 삭제 필터까지 끄므로 명시적으로 거른다.
      .andWhere('player.deletedAt IS NULL');

    if (seasonId !== undefined && seasonId !== null) {
      query.andWhere('game.seasonId = :seasonId', {
        seasonId: Number(seasonId),
      });
    }

    applySince(query, since);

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
    since?: string | null,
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

    applySince(query, since);

    const rows = await query.groupBy('log.playerId').getRawMany();
    return rows.map((row) => ({
      playerId: Number(row.playerId),
      gamesPlayed: Number(row.gamesPlayed),
    }));
  }

  // 승점용: 완료 경기의 (경기 x 팀) 스코어. 다른 화면과 같이 logitem.value 합으로 계산하고,
  // 소프트 삭제 선수 로그는 포함·하드 삭제(player null) 로그는 제외한다.
  async aggregateMatchScores(filter: MatchFilter): Promise<MatchTeamScore[]> {
    if (filter.gameIds && filter.gameIds.length === 0) return [];
    const query = this.logRepository
      .createQueryBuilder('log')
      .withDeleted()
      .innerJoin('log.logitem', 'logitem')
      .innerJoin('log.game', 'game')
      .innerJoin('log.player', 'player')
      .innerJoin(
        InGamePlayer,
        'igp',
        'igp.gameId = log.gameId AND igp.playerId = log.playerId',
      )
      .select('log.gameId', 'gameId')
      .addSelect('igp.team', 'team')
      .addSelect('SUM(logitem.value)', 'score');
    this.applyMatchFilter(query, filter);
    const rows = await query
      .groupBy('log.gameId')
      .addGroupBy('igp.team')
      .getRawMany();
    return rows.map((r) => ({
      gameId: Number(r.gameId),
      team: r.team,
      score: Number(r.score),
    }));
  }

  // 승점용: 완료 경기에 실제 로그를 남긴 선수와 소속 팀
  async findMatchParticipants(
    filter: MatchFilter,
  ): Promise<MatchParticipant[]> {
    if (filter.gameIds && filter.gameIds.length === 0) return [];
    const query = this.logRepository
      .createQueryBuilder('log')
      .innerJoin('log.game', 'game')
      .innerJoin(
        InGamePlayer,
        'igp',
        'igp.gameId = log.gameId AND igp.playerId = log.playerId',
      )
      .select('log.gameId', 'gameId')
      .addSelect('log.playerId', 'playerId')
      .addSelect('igp.team', 'team');
    this.applyMatchFilter(query, filter);
    const rows = await query
      .groupBy('log.gameId')
      .addGroupBy('log.playerId')
      .addGroupBy('igp.team')
      .getRawMany();
    return rows.map((r) => ({
      gameId: Number(r.gameId),
      playerId: Number(r.playerId),
      team: r.team,
    }));
  }

  private applyMatchFilter(
    query: SelectQueryBuilder<Log>,
    { groupId, seasonId, gameIds, since }: MatchFilter,
  ) {
    query
      .where('log.groupId = :groupId', { groupId: Number(groupId) })
      .andWhere("game.status = 'FINISHED'");
    if (seasonId !== undefined && seasonId !== null) {
      query.andWhere('game.seasonId = :seasonId', {
        seasonId: Number(seasonId),
      });
    }
    if (gameIds) {
      query.andWhere('log.gameId IN (:...gameIds)', { gameIds });
    }
    applySince(query, since);
  }
}
