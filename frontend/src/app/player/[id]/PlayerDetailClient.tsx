"use client";

import React from "react";
import {
  GameRecord,
  Player,
  PlayerContribution,
  PlayerTeamImpact,
} from "./types";
import ContributionCard from "./ContributionCard";
import SeasonReportCard from "./SeasonReportCard";
import TeamShareCard from "./TeamShareCard";
import ChemistryCard from "./ChemistryCard";
import RecentGamesCard from "./RecentGamesCard";
import { buildHeadline, buildSummary, recordText } from "./report";
import * as S from "./styles/ReportStyles";
import ProLock from "@/app/components/ProLock";
import {
  SAMPLE_CONTRIBUTION,
  SAMPLE_TEAMMATES,
  SAMPLE_TEAM_IMPACT,
} from "@/lib/planSamples";

interface PlayerDetailClientProps {
  player: Player;
  gameRecords: GameRecord[];
  contribution: PlayerContribution | null;
  teamImpact: PlayerTeamImpact | null;
}

// 선수 리포트 본문 (선수 상세 페이지 조합안 D: 팀 공헌형 축·구성 + 기록 스탯형 톤).
// 상단 바(시즌 선택·선수 전환)는 로딩 중에도 보이도록 PlayerDetail이 그린다.
export default function PlayerDetailClient({
  player,
  gameRecords,
  contribution,
  teamImpact,
}: PlayerDetailClientProps) {
  const headline = buildHeadline(player.name, contribution, teamImpact);

  const meta = [
    player.backnumber !== null && player.backnumber !== undefined && player.backnumber !== ""
      ? `#${player.backnumber}`
      : null,
    player.position || null,
    teamImpact?.hasData
      ? teamImpact.locked
        ? `최근 ${teamImpact.windowDays ?? 30}일 ${teamImpact.finishedGames}경기`
        : `${teamImpact.finishedGames}경기 ${recordText(teamImpact.record)}`
      : `${gameRecords.length}경기`,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <>
        <S.Hero>
          <S.HeroMeta>{meta}</S.HeroMeta>
          <S.HeroTitle>
            {headline.lead}
            <br />
            {headline.title}
          </S.HeroTitle>
          <S.HeroText>{buildSummary(contribution, teamImpact)}</S.HeroText>
        </S.Hero>

        <ContributionCard
          playerId={player.id}
          playerName={player.name}
          contribution={contribution}
        />

        {teamImpact?.hasData && !teamImpact.locked && (
          <>
            <SeasonReportCard impact={teamImpact} contribution={contribution} />
            <TeamShareCard impact={teamImpact} playerName={player.name} />
            <ChemistryCard mates={teamImpact.bestTeammates} />
          </>
        )}

        {/* 무료 플랜: 팀 내 비중 공유 카드는 그대로, 시즌 성적표·케미는 샘플 블러로 잠근다 */}
        {teamImpact?.hasData && teamImpact.locked && (
          <>
            <ProLock
              placement="player_season_report"
              message="시즌 성적표는 프로에서 볼 수 있어요"
            >
              <SeasonReportCard
                impact={SAMPLE_TEAM_IMPACT}
                contribution={SAMPLE_CONTRIBUTION}
              />
            </ProLock>
            <TeamShareCard impact={teamImpact} playerName={player.name} />
            <ProLock
              placement="player_chemistry"
              message="케미 랭킹은 프로에서 볼 수 있어요"
            >
              <ChemistryCard mates={SAMPLE_TEAMMATES} />
            </ProLock>
          </>
        )}

        <RecentGamesCard
          records={gameRecords}
          summaries={teamImpact?.games ?? []}
        />
    </>
  );
}
