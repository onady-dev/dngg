"use client";

import { PlayerTeamImpact } from "./types";
import * as S from "./styles/ReportStyles";

// 팀 기록의 이 비율 이상을 혼자 맡으면 강조색으로 칠한다.
const STRONG_SHARE = 30;

interface Props {
  impact: PlayerTeamImpact;
  playerName: string;
}

export default function TeamShareCard({ impact, playerName }: Props) {
  const shares = impact.contributions.filter((c) => c.present);
  const { avgPointsInWins, avgPointsInLosses } = impact.impact;
  const hasSplit = avgPointsInWins !== null || avgPointsInLosses !== null;
  if (shares.length === 0 && !hasSplit) return null;

  return (
    <S.Card>
      <S.CardTitle>팀 안에서의 비중</S.CardTitle>
      {shares.length > 0 && (
        <>
          <S.CardSub>{playerName} 선수가 뛴 경기의 팀 기록 중 본인의 몫</S.CardSub>
          {shares.map((c) => (
            <S.ShareRow key={c.key}>
              <S.ShareLabel title={c.label}>{c.label}</S.ShareLabel>
              <S.ShareTrack>
                <S.ShareFill $pct={c.share ?? 0} $strong={(c.share ?? 0) >= STRONG_SHARE} />
              </S.ShareTrack>
              <S.ShareValue>{c.share !== null ? `${c.share}%` : "—"}</S.ShareValue>
            </S.ShareRow>
          ))}
        </>
      )}
      {hasSplit && (
        <S.TileGrid $cols={2} style={{ marginTop: shares.length > 0 ? 16 : 0 }}>
          <S.Tile>
            <S.TileKey>이긴 경기 득점</S.TileKey>
            <S.TileValue>
              {avgPointsInWins !== null ? `${avgPointsInWins}점` : "—"}
            </S.TileValue>
          </S.Tile>
          <S.Tile>
            <S.TileKey>진 경기 득점</S.TileKey>
            <S.TileValue>
              {avgPointsInLosses !== null ? `${avgPointsInLosses}점` : "—"}
            </S.TileValue>
          </S.Tile>
        </S.TileGrid>
      )}
    </S.Card>
  );
}
