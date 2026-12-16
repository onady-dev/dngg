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

interface PlayerDetailClientProps {
  player: Player;
  gameRecords: GameRecord[];
  allLogItemNames: string[];
  contribution: PlayerContribution | null;
  teamImpact: PlayerTeamImpact | null;
}

// 선수 리포트 본문 (선수 상세 페이지 조합안 D: 팀 공헌형 축·구성 + 기록 스탯형 톤).
// 상단 바(시즌 선택·선수 전환)는 로딩 중에도 보이도록 PlayerDetail이 그린다.
export default function PlayerDetailClient({
  player,
  gameRecords,
  allLogItemNames,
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
      ? `${teamImpact.finishedGames}경기 ${recordText(teamImpact.record)}`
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

        {teamImpact?.hasData && (
          <>
            <SeasonReportCard impact={teamImpact} contribution={contribution} />
            <TeamShareCard impact={teamImpact} playerName={player.name} />
            <ChemistryCard mates={teamImpact.bestTeammates} />
          </>
        )}

        <RecentGamesCard
          records={gameRecords}
          summaries={teamImpact?.games ?? []}
          logItemNames={allLogItemNames}
        />
    </>
  );
}
