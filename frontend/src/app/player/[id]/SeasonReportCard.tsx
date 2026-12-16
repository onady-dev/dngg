"use client";

import { PlayerContribution, PlayerTeamImpact } from "./types";
import { RESULT_TEXT, recordText, signed, streakText } from "./report";
import * as S from "./styles/ReportStyles";

interface Props {
  impact: PlayerTeamImpact;
  contribution: PlayerContribution | null;
}

export default function SeasonReportCard({ impact, contribution }: Props) {
  const { clutch, streak, record } = impact;
  const closeMargin = contribution?.closeMargin ?? 5;
  const attendance = contribution?.attendance;

  const tiles = [
    {
      k: "승점",
      v: impact.matchPoints !== undefined ? `${impact.matchPoints}` : "—",
      s:
        impact.matchPointsPerGame !== undefined
          ? `경기당 ${impact.matchPointsPerGame.toFixed(1)}`
          : "",
    },
    {
      k: "득실 마진",
      v: signed(impact.avgMargin),
      s: `${impact.avgTeamScore} : ${impact.avgOpponentScore}`,
    },
    {
      k: "접전 성적",
      v: clutch.games > 0 ? recordText(clutch) : "—",
      s: `${closeMargin}점 차 이내`,
    },
    {
      k: "승률",
      v: impact.winRate !== null ? `${impact.winRate}%` : "—",
      s: recordText(record),
    },
    {
      k: "최다 연승",
      v: `${streak.best}`,
      s: streakText(impact) || "—",
    },
    {
      k: "출석",
      v: attendance ? `${attendance.played}/${attendance.total}` : "—",
      s:
        attendance && attendance.total > 0
          ? `참여율 ${Math.round((attendance.played / attendance.total) * 100)}%`
          : "",
    },
  ];

  // 백엔드는 오래된 경기 → 최신 순으로 준다. 시안대로 최신을 왼쪽에 둔다.
  const form = [...impact.recentForm].reverse();

  return (
    <S.Card>
      <S.CardTitle>시즌 성적표</S.CardTitle>
      <S.TileGrid>
        {tiles.map((t) => (
          <S.Tile key={t.k}>
            <S.TileKey>{t.k}</S.TileKey>
            <S.TileValue>{t.v}</S.TileValue>
            <S.TileSub>{t.s || " "}</S.TileSub>
          </S.Tile>
        ))}
      </S.TileGrid>
      {form.length > 0 && (
        <>
          <S.FormTitle>
            최근 {form.length}경기 <span>· 왼쪽이 최신</span>
          </S.FormTitle>
          <S.FormRow>
            {form.map((r, i) => (
              <S.FormChip key={i} $result={r}>
                {RESULT_TEXT[r]}
              </S.FormChip>
            ))}
          </S.FormRow>
        </>
      )}
    </S.Card>
  );
}
