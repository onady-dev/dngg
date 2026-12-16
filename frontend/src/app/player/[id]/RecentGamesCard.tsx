"use client";

import { useState } from "react";
import FullRecordTable from "./FullRecordTable";
import { GameRecord, GameSummary } from "./types";
import { RESULT_TEXT } from "./report";
import * as S from "./styles/ReportStyles";

const RECENT_LIMIT = 3;

interface Props {
  records: GameRecord[]; // 최신순, 진행 중 경기 포함
  summaries: GameSummary[]; // 완료 경기 결과
  logItemNames: string[];
}

// "16점 · 어시스트 6 · 리바운드 3": 득점 + 득점 외 항목 중 많은 순 2개
function statLine(record: GameRecord): string {
  const others = record.logs
    .filter((l) => l.value <= 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, 2)
    .map((l) => `${l.name} ${l.count}`);
  return [`${record.totalScore}점`, ...others].join(" · ");
}

// "2026-08-12" → "08/12"
const shortDate = (date: string) => {
  const m = /^\d{4}-(\d{2})-(\d{2})/.exec(date);
  return m ? `${m[1]}/${m[2]}` : date;
};

export default function RecentGamesCard({ records, summaries, logItemNames }: Props) {
  const [open, setOpen] = useState(false);
  if (records.length === 0) return null;

  const byGame = new Map(summaries.map((g) => [g.gameId, g]));

  return (
    <S.Card>
      <S.CardTitle style={{ marginBottom: 6 }}>최근 경기</S.CardTitle>
      {records.slice(0, RECENT_LIMIT).map((r) => {
        const g = byGame.get(r.gameId) ?? null;
        return (
          <S.ListRow key={r.gameId}>
            <S.ResultBadge $result={g?.result ?? null}>
              {g ? RESULT_TEXT[g.result] : "–"}
            </S.ResultBadge>
            <S.RowMain>
              <S.RowTitle>
                {shortDate(r.gameDate)} {r.gameName}
              </S.RowTitle>
              <S.RowSub>{statLine(r)}</S.RowSub>
            </S.RowMain>
            <S.RowEnd>{g ? `${g.myScore} : ${g.oppScore}` : "진행 중"}</S.RowEnd>
          </S.ListRow>
        );
      })}
      <S.GhostButton onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        {open
          ? "경기별 전체 기록 접기 ▴"
          : `경기별 전체 기록 보기 (${records.length}경기) ▾`}
      </S.GhostButton>
      {open && (
        <S.TableWrap>
          <FullRecordTable records={records} logItemNames={logItemNames} />
        </S.TableWrap>
      )}
    </S.Card>
  );
}
