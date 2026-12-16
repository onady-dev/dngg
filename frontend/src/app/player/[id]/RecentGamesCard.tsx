"use client";

import React, { useState } from "react";
import { GameRecord, GameSummary } from "./types";
import { RESULT_TEXT } from "./report";
import * as S from "./styles/ReportStyles";

const RECENT_LIMIT = 3;
const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

interface Props {
  records: GameRecord[]; // 최신순, 진행 중 경기 포함
  summaries: GameSummary[]; // 완료 경기 결과
}

// "2026-08-12" → "2026.08.12 (수)". 시간대 영향을 받지 않게 UTC로 요일을 구한다.
export function formatGameDate(date: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(date);
  if (!m) return date;
  const day = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay();
  return `${m[1]}.${m[2]}.${m[3]} (${WEEKDAYS[day]})`;
}

// 그 경기에서 남긴 기록 전부: "2점 3 · 리바운드 4 · 턴오버 1" (많은 순).
// 항목 중간("파울 / 1")에서 줄이 바뀌지 않도록 항목마다 줄바꿈을 막는다.
function StatItems({ record }: { record: GameRecord }) {
  const items = [...record.logs].sort((a, b) => b.count - a.count);
  return (
    <>
      {items.map((l, i) => (
        <React.Fragment key={l.name}>
          {i > 0 && " · "}
          <span style={{ whiteSpace: "nowrap" }}>
            {l.name} {l.count}
          </span>
        </React.Fragment>
      ))}
    </>
  );
}

function GameRow({ record, summary }: { record: GameRecord; summary: GameSummary | null }) {
  const team = summary?.team;
  // 스코어는 홈 : 원정 순서로, 팀 이름 사이에 둔다.
  const score =
    summary && team
      ? team === "home"
        ? `${summary.myScore} : ${summary.oppScore}`
        : `${summary.oppScore} : ${summary.myScore}`
      : "vs";
  const inProgress = !summary;

  return (
    <S.ListRow style={{ alignItems: "flex-start" }}>
      <S.ResultBadge $result={summary?.result ?? null} style={{ marginTop: 2 }}>
        {summary ? RESULT_TEXT[summary.result] : "–"}
      </S.ResultBadge>
      <S.RowMain>
        <S.GameMeta>
          {formatGameDate(record.gameDate)}
          {inProgress && " · 진행 중"}
        </S.GameMeta>
        <S.Matchup>
          <S.TeamName $mine={team === "home"}>{record.homeTeamName}</S.TeamName>
          <S.MatchScore>{score}</S.MatchScore>
          <S.TeamName $mine={team === "away"}>{record.awayTeamName}</S.TeamName>
        </S.Matchup>
        {record.logs.length > 0 && (
          <S.StatLine>
            <StatItems record={record} />
          </S.StatLine>
        )}
      </S.RowMain>
      <S.PointsEnd>
        <strong>{record.totalScore}</strong>
        <small>득점</small>
      </S.PointsEnd>
    </S.ListRow>
  );
}

export default function RecentGamesCard({ records, summaries }: Props) {
  const [open, setOpen] = useState(false);
  if (records.length === 0) return null;

  const byGame = new Map(summaries.map((g) => [g.gameId, g]));
  const visible = open ? records : records.slice(0, RECENT_LIMIT);

  return (
    <S.Card>
      <S.CardTitle style={{ marginBottom: 2 }}>
        {open ? `전체 경기 ${records.length}` : "최근 경기"}
      </S.CardTitle>
      <S.CardSub style={{ margin: "0 0 4px" }}>
        굵은 파란 글씨가 소속 팀 · 스코어는 홈 : 원정
      </S.CardSub>
      {visible.map((r) => (
        <GameRow key={r.gameId} record={r} summary={byGame.get(r.gameId) ?? null} />
      ))}
      {records.length > RECENT_LIMIT && (
        <S.GhostButton onClick={() => setOpen((v) => !v)} aria-expanded={open}>
          {open ? "접기 ▴" : `전체 경기 보기 (${records.length}경기) ▾`}
        </S.GhostButton>
      )}
    </S.Card>
  );
}
