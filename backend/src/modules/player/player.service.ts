import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { assertSameGroup } from 'src/common/group-access';
import { PostPlayerRequestDto } from './player.request.dto';
import { PlayerRepository } from 'src/repository/player.repository';
import { Player } from 'src/entities/Player.entity';
import { QueryFailedError } from 'typeorm';
import { InGamePlayersRepository } from 'src/repository/inGamePlayers.repository';
import { AbilityRepository } from 'src/repository/ability.repository';
import { computeAbility } from './ability.util';
import { PlayerAbility } from './ability.types';
import { TeamImpactRepository } from 'src/repository/team-impact.repository';
import { computeTeamImpact } from './team-impact.util';
import { PlayerTeamImpact } from './team-impact.types';
import { computeContribution } from './contribution.util';
import { PlayerContribution } from './contribution.types';
import { GroupPlan, PlanService } from '../plan/plan.service';
import {
  LockedContribution,
  LockedTeamImpact,
  maskContribution,
  maskTeamImpact,
} from './plan-mask';

@Injectable()
export class PlayerService {
  constructor(
    private readonly playerRepository: PlayerRepository,
    private readonly inGamePlayersRepository: InGamePlayersRepository,
    private readonly abilityRepository: AbilityRepository,
    private readonly teamImpactRepository: TeamImpactRepository,
    // 선택 주입: 기존 단위 테스트는 4개 인자로 생성한다(없으면 pro 취급).
    private readonly planService?: PlanService,
  ) {}

  // 보는 대상(선수 소속 그룹)의 플랜. 무료면 시즌 선택을 무시하고 최근 기간만 본다.
  private async scopeFor(
    groupId: number,
    seasonId?: number,
  ): Promise<{ plan: GroupPlan; seasonId?: number; since: string | null }> {
    const plan = this.planService
      ? await this.planService.getGroupPlan(groupId)
      : { tier: 'pro' as const, since: null, windowDays: 0 };
    return plan.tier === 'free'
      ? { plan, seasonId: undefined, since: plan.since }
      : { plan, seasonId, since: null };
  }

  async getPlayerByGroupId(groupId: number) {
    return this.playerRepository.findByGroupId(groupId);
  }

  async getPlayerByPlayerId(id: number) {
    return this.playerRepository.findById(id);
  }

  async createPlayer(dto: PostPlayerRequestDto) {
    const playerInstance = plainToInstance(Player, { ...dto });
    return await this.playerRepository.savePlayer(playerInstance);
  }

  async updatePlayer(
    id: number,
    dto: PostPlayerRequestDto,
    userGroupId: number,
  ) {
    await this.assertPlayerInGroup(id, userGroupId);
    const playerInstance = plainToInstance(Player, { ...dto });
    await this.playerRepository.updatePlayer(id, playerInstance);
    return await this.playerRepository.findById(id);
  }

  async deletePlayer(id: number, userGroupId: number) {
    await this.assertPlayerInGroup(id, userGroupId);
    return await this.playerRepository.deletePlayer(id);
  }

  // 대상 선수가 요청자의 소속 그룹 소유인지 검증한다.
  private async assertPlayerInGroup(playerId: number, userGroupId: number) {
    const player = await this.playerRepository.findActiveById(playerId);
    if (!player) {
      throw new NotFoundException('선수를 찾을 수 없습니다.');
    }
    assertSameGroup(userGroupId, player.groupId);
  }

  async getTotalGamesPlayed(id: number) {
    const test = await this.inGamePlayersRepository.getTotalGamesPlayed(id);
    return test;
  }

  async getPlayerAbility(
    id: number,
    seasonId?: number,
  ): Promise<PlayerAbility> {
    const player = await this.playerRepository.findById(id);
    if (!player) {
      throw new NotFoundException('선수를 찾을 수 없습니다.');
    }
    const groupId = player.groupId;
    const scope = await this.scopeFor(groupId, seasonId);
    const [rows, gamesPlayed] = await Promise.all([
      this.abilityRepository.aggregateGroupAbility(
        groupId,
        scope.seasonId,
        scope.since,
      ),
      this.abilityRepository.aggregateGamesPlayed(
        groupId,
        scope.seasonId,
        scope.since,
      ),
    ]);
    return computeAbility({ rows, gamesPlayed, targetPlayerId: id, groupId });
  }

  async getPlayerTeamImpact(
    id: number,
    seasonId?: number,
  ): Promise<PlayerTeamImpact | LockedTeamImpact> {
    const player = await this.playerRepository.findById(id);
    if (!player) {
      throw new NotFoundException('선수를 찾을 수 없습니다.');
    }
    const groupId = player.groupId;
    const scope = await this.scopeFor(groupId, seasonId);
    const games = await this.teamImpactRepository.findFinishedGames(
      id,
      scope.seasonId,
      scope.since,
    );
    const gameIds = games.map((g) => g.gameId);
    const [teamAgg, selfAgg, roster] = await Promise.all([
      this.teamImpactRepository.aggregateTeamByItem(gameIds),
      this.teamImpactRepository.aggregateSelfByItem(id, gameIds),
      this.teamImpactRepository.findTeammates(id, gameIds),
    ]);
    const result = computeTeamImpact({
      games,
      teamAgg,
      selfAgg,
      roster,
      targetPlayerId: id,
      groupId,
    });
    return scope.plan.tier === 'free'
      ? maskTeamImpact(result, scope.plan.windowDays)
      : result;
  }

  // 팀 공헌 지수: 승패·출석 기반 6축을 그룹 내 상대평가한다(종목 무관).
  async getPlayerContribution(
    id: number,
    seasonId?: number,
  ): Promise<PlayerContribution | LockedContribution> {
    const player = await this.playerRepository.findById(id);
    if (!player) {
      throw new NotFoundException('선수를 찾을 수 없습니다.');
    }
    const groupId = player.groupId;
    const scope = await this.scopeFor(groupId, seasonId);
    const participants =
      await this.teamImpactRepository.findGroupFinishedParticipants(
        groupId,
        scope.seasonId,
        scope.since,
      );
    const gameIds = [...new Set(participants.map((p) => p.gameId))];
    const teamAgg =
      await this.teamImpactRepository.aggregateTeamByItem(gameIds);
    const result = computeContribution({
      participants,
      teamAgg,
      targetPlayerId: id,
      groupId,
    });
    return scope.plan.tier === 'free'
      ? maskContribution(result, scope.plan.windowDays)
      : result;
  }
}
