import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { LogRepository } from 'src/repository/log.repository';
import { GameRepository } from 'src/repository/game.repository';
import { PatchLogRequestDto, PostLogRequestDto } from './log.request.dto';
import { plainToInstance } from 'class-transformer';
import { Log } from 'src/entities/Log.entity';
import { Player as PlayerEntity } from 'src/entities/Player.entity';
import { Logitem } from 'src/entities/Logitem.entity';
import { InGamePlayer } from 'src/entities/InGamePlayer.entity';
import { GameSummary, Player } from './types';
import { assertIdsInGroup, findOwnedGame } from 'src/common/group-access';
import { RankingsRepository } from 'src/repository/rankings.repository';
import { computeRankings, trimToLeaders } from './rankings.util';
import { RankingsResponse } from './rankings.types';
import { computeEfficiency } from 'src/common/efficiency';
import { aggregateMatchRecords } from 'src/common/match-points';
import { GroupPlan, PlanService } from '../plan/plan.service';

@Injectable()
export class LogService {
  constructor(
    private readonly logRepository: LogRepository,
    private readonly gameRepository: GameRepository,
    private readonly dataSource: DataSource,
    private readonly rankingsRepository: RankingsRepository,
    // 선택 주입: 기존 단위 테스트는 4개 인자로 생성한다(없으면 pro 취급).
    // 운영 DI에서는 항상 주입된다.
    private readonly planService?: PlanService,
  ) {}

  // 보는 대상 그룹의 플랜 (보는 사람과 무관)
  private async planFor(groupId: number): Promise<GroupPlan> {
    if (!this.planService) return { tier: 'pro', since: null, windowDays: 0 };
    return this.planService.getGroupPlan(Number(groupId));
  }

  // 무료 플랜이 볼 수 없는 날짜(하한 이전)인지. 'YYYY-MM-DD' 문자열 비교.
  private isBeforeWindow(plan: GroupPlan, date: string): boolean {
    return !!plan.since && String(date) < plan.since;
  }

  // 대상 게임이 요청자의 소속 그룹 소유인지 검증하고 게임을 반환한다.
  private async assertGameInGroup(gameId: number, userGroupId: number) {
    return findOwnedGame(this.gameRepository, gameId, userGroupId);
  }

  async getLogByGroupId(groupId: number) {
    const plan = await this.planFor(groupId);
    return this.logRepository.findByGroupId(groupId, plan.since);
  }

  async getLogByDaily(dateString: string, groupId: number) {
    const plan = await this.planFor(groupId);
    if (this.isBeforeWindow(plan, dateString)) return [];
    const playerMap = new Map<number, Player>();
    const logs = await this.logRepository.findByDaily(dateString, groupId);
    logs?.forEach((log: any) => {
      if (!log.player) {
        return;
      }

      const getPlayerMap = playerMap.get(log.playerId);
      playerMap.set(log.playerId, {
        id: log.playerId,
        name: log.player.name,
        backnumber: Number(log.player.backnumber),
        totalScore: (getPlayerMap?.totalScore || 0) + log.logitem.value,
        efficiency: 0,
        matchPoints: 0,
        logItem: {
          ...getPlayerMap?.logItem,
          [log.logitemId]: {
            ...log.logitem,
            count: (getPlayerMap?.logItem[log.logitemId]?.count || 0) + 1,
            value:
              (getPlayerMap?.logItem[log.logitemId]?.value || 0) +
              log.logitem.value,
          },
        },
      });
    });
    // 승점: 이 날짜 로그가 있는 경기 중 완료된 경기만, 경기 전체 스코어로 판정한다.
    const gameIds = Array.from(
      new Set((logs ?? []).map((log: any) => Number(log.gameId))),
    );
    const matchFilter = { groupId: Number(groupId), gameIds };
    const [scores, participants] = await Promise.all([
      this.rankingsRepository.aggregateMatchScores(matchFilter),
      this.rankingsRepository.findMatchParticipants(matchFilter),
    ]);
    const matchRecords = aggregateMatchRecords(scores, participants);

    return Array.from(playerMap.values()).map((player) => ({
      ...player,
      matchPoints: matchRecords.get(player.id)?.points ?? 0,
      efficiency: computeEfficiency(
        Object.values(player.logItem).map((item) => ({
          name: item.name,
          count: item.count,
          valueSum: item.value,
        })),
      ),
    }));
  }

  async getDailyDates(groupId: number) {
    const plan = await this.planFor(groupId);
    return this.logRepository.findDailyDates(groupId, plan.since);
  }

  async getDailyGames(dateString: string, groupId: number) {
    const plan = await this.planFor(groupId);
    if (this.isBeforeWindow(plan, dateString)) return [];
    const logs = await this.logRepository.findDailyLogsWithGame(
      dateString,
      groupId,
    );
    if (!logs || logs.length === 0) {
      return [];
    }

    // 게임별 선수의 홈/어웨이 소속 매핑
    const gameIds = Array.from(new Set(logs.map((log) => log.gameId)));
    const inGamePlayers = await this.dataSource
      .getRepository(InGamePlayer)
      .find({ where: { gameId: In(gameIds), groupId: Number(groupId) } });
    const teamByGamePlayer = new Map<string, string>();
    inGamePlayers.forEach((igp) => {
      teamByGamePlayer.set(`${igp.gameId}:${igp.playerId}`, igp.team);
    });

    const gameMap = new Map<number, GameSummary>();
    logs.forEach((log) => {
      if (!log.game || log.game.status === 'DELETED') {
        return;
      }
      let summary = gameMap.get(log.gameId);
      if (!summary) {
        summary = {
          id: log.gameId,
          homeTeamName: log.game.homeTeamName,
          awayTeamName: log.game.awayTeamName,
          homeScore: 0,
          awayScore: 0,
          status: log.game.status,
        };
        gameMap.set(log.gameId, summary);
      }
      if (!log.player) {
        return; // FK 제거 정책: 삭제된 선수 로그는 스코어 합산에서 제외
      }
      const team = teamByGamePlayer.get(`${log.gameId}:${log.playerId}`);
      if (team === 'home') {
        summary.homeScore += log.logitem.value;
      } else if (team === 'away') {
        summary.awayScore += log.logitem.value;
      }
    });
    return Array.from(gameMap.values());
  }

  async getLogByGameId(gameId: number) {
    return this.logRepository.findLogsByGameId(gameId);
  }

  // 시즌 성적표의 원천이 되는 선수 전체 로그 — 무료 플랜이면 최근 기간만 내려준다.
  // 대상 그룹은 선수 소속 그룹(소프트 삭제 선수 포함)으로 판정한다.
  async getLogByPlayerId(playerId: number, seasonId?: number) {
    let since: string | null = null;
    if (this.planService) {
      const player = await this.dataSource
        .getRepository(PlayerEntity)
        .findOne({ where: { id: Number(playerId) }, withDeleted: true });
      if (player) {
        const plan = await this.planFor(player.groupId);
        if (plan.since) {
          since = plan.since;
          seasonId = undefined; // 무료 플랜은 시즌 선택 대신 최근 기간
        }
      }
    }
    return this.logRepository.findByPlayerId(playerId, seasonId, since);
  }

  async getLogByLogitemId(logitemId: number) {
    return this.logRepository.findByLogitemId(logitemId);
  }

  async getLogByLogItemIdAndGroupId(logitemId: number, groupId: number) {
    return this.logRepository.findByLogItemIdAndGroupId(logitemId, groupId);
  }

  // 랭킹 집계. seasonId가 없으면 전체(시즌 미지정 경기 포함).
  async getRankings(
    groupId: number,
    seasonId?: number,
  ): Promise<RankingsResponse> {
    const plan = await this.planFor(groupId);
    const free = plan.tier === 'free';
    // 무료 플랜은 시즌 선택을 무시하고 최근 기간만 집계한다.
    const season = free ? undefined : seasonId;
    const since = free ? plan.since : null;
    const matchFilter = { groupId, seasonId: season, since };
    const [rows, gamesPlayed, matchScores, matchParticipants] =
      await Promise.all([
        this.rankingsRepository.aggregateRankings(groupId, season, since),
        this.rankingsRepository.aggregateLoggedGamesPlayed(
          groupId,
          season,
          since,
        ),
        this.rankingsRepository.aggregateMatchScores(matchFilter),
        this.rankingsRepository.findMatchParticipants(matchFilter),
      ]);
    const result = computeRankings({
      rows,
      gamesPlayed,
      matchRecords: aggregateMatchRecords(matchScores, matchParticipants),
    });
    if (!free) return { ...result, locked: false, windowDays: null };
    return {
      rankings: trimToLeaders(result.rankings),
      locked: true,
      windowDays: plan.windowDays,
    };
  }

  async createLog(log: PostLogRequestDto, userGroupId: number) {
    // DTO의 groupId가 아닌 게임의 실제 소유 그룹으로 검증한다.
    const game = await this.assertGameInGroup(log.gameId, userGroupId);

    // 선수/기록 항목도 요청자 그룹 소속인지 검증한다.
    // 서로 의존하지 않는 소유권 검증과 마지막 순번 조회는 함께 실행한다.
    // 기록 입력의 DB 왕복 횟수를 줄여 이동통신망에서의 체감 지연과 풀 점유를 낮춘다.
    const [, , lastLog] = await Promise.all([
      assertIdsInGroup(
        this.dataSource.getRepository(PlayerEntity),
        [log.playerId],
        userGroupId,
        '다른 그룹의 선수는 사용할 수 없습니다.',
      ),
      assertIdsInGroup(
        this.dataSource.getRepository(Logitem),
        [log.logitemId],
        userGroupId,
        '다른 그룹의 기록 항목은 사용할 수 없습니다.',
      ),
      this.logRepository.findLastLogByGameId(log.gameId),
    ]);

    const rosterPlayer = await this.dataSource
      .getRepository(InGamePlayer)
      .findOne({
        where: {
          groupId: userGroupId,
          gameId: log.gameId,
          playerId: log.playerId,
          active: true,
        },
      });
    if (!rosterPlayer) {
      throw new HttpException(
        '현재 경기 명단에 포함된 선수만 기록할 수 있습니다.',
        HttpStatus.BAD_REQUEST,
      );
    }

    // 현재 게임의 마지막 시퀀스 번호 조회 결과로 새 순번을 만든다.
    const sequence = lastLog ? lastLog.sequence + 1 : 1;

    // 쿼터는 클라이언트가 아닌 서버(게임의 현재 쿼터)가 결정한다.
    const logInstance = plainToInstance(Log, {
      ...log,
      sequence,
      quarter: game.currentQuarter ?? 1,
    });
    const created = await this.logRepository.createLog(logInstance);
    // A recorded event is definitive evidence that the player took part.
    if (!rosterPlayer.participated) {
      await this.dataSource
        .getRepository(InGamePlayer)
        .update(
          { groupId: userGroupId, gameId: log.gameId, playerId: log.playerId },
          { participated: true },
        );
    }
    return created;
  }

  // 이미 입력한 기록의 선수나 항목을 고친다. 순번(sequence)과 쿼터는 그대로 둔다.
  async updateLog(logId: number, dto: PatchLogRequestDto, userGroupId: number) {
    const log = await this.logRepository.findLogById(logId);
    if (!log) {
      throw new HttpException(
        '수정할 기록을 찾을 수 없습니다.',
        HttpStatus.NOT_FOUND,
      );
    }
    // 로그의 groupId가 아니라 게임의 실제 소유 그룹으로 검증한다.
    await this.assertGameInGroup(log.gameId, userGroupId);

    const fields: { playerId?: number; logitemId?: number } = {};
    if (dto.playerId !== undefined && dto.playerId !== log.playerId) {
      // 기록 입력과 같은 규칙: 현재 경기 명단에 있는 선수만 허용한다.
      const rosterPlayer = await this.dataSource
        .getRepository(InGamePlayer)
        .findOne({
          where: {
            groupId: userGroupId,
            gameId: log.gameId,
            playerId: dto.playerId,
            active: true,
          },
        });
      if (!rosterPlayer) {
        throw new HttpException(
          '현재 경기 명단에 포함된 선수만 기록할 수 있습니다.',
          HttpStatus.BAD_REQUEST,
        );
      }
      fields.playerId = dto.playerId;
      if (!rosterPlayer.participated) {
        await this.dataSource
          .getRepository(InGamePlayer)
          .update(
            {
              groupId: userGroupId,
              gameId: log.gameId,
              playerId: dto.playerId,
            },
            { participated: true },
          );
      }
    }
    if (dto.logitemId !== undefined && dto.logitemId !== log.logitemId) {
      await assertIdsInGroup(
        this.dataSource.getRepository(Logitem),
        [dto.logitemId],
        userGroupId,
        '다른 그룹의 기록 항목은 사용할 수 없습니다.',
      );
      fields.logitemId = dto.logitemId;
    }

    if (Object.keys(fields).length > 0) {
      await this.logRepository.updateLog(logId, fields);
    }
    return { ...log, ...fields };
  }

  async undoLastLog(gameId: number, userGroupId: number) {
    await this.assertGameInGroup(gameId, userGroupId);

    // 게임의 마지막 로그 조회
    const lastLog = await this.logRepository.findLastLogByGameId(gameId);
    if (!lastLog) {
      throw new Error('되돌릴 로그가 없습니다.');
    }

    // 로그 삭제
    await this.logRepository.removeLog(lastLog.id);
    return lastLog;
  }

  async redoLog(gameId: number, sequence: number, userGroupId: number) {
    await this.assertGameInGroup(gameId, userGroupId);

    // 특정 시퀀스의 로그 복원
    const log = await this.logRepository.findLogByGameIdAndSequence(
      gameId,
      sequence,
    );
    if (!log) {
      throw new HttpException(
        '복원할 로그를 찾을 수 없습니다.',
        HttpStatus.BAD_REQUEST,
      );
    }
    // 새로운 로그 생성 (마지막 시퀀스 + 1)
    const lastLog = await this.logRepository.findLastLogByGameId(gameId);
    const newSequence = lastLog ? lastLog.sequence + 1 : 1;

    const newLog = plainToInstance(Log, {
      ...log,
      sequence: newSequence,
      id: undefined, // 새로운 ID 생성을 위해 undefined 설정
    });

    return this.logRepository.createLog(newLog);
  }
}
