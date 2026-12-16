"use client";

import Link from "next/link";
import { TeammateChemistry } from "./types";
import { recordText } from "./report";
import * as S from "./styles/ReportStyles";

export default function ChemistryCard({ mates }: { mates: TeammateChemistry[] }) {
  if (mates.length === 0) return null;
  return (
    <S.Card>
      <S.CardTitle style={{ marginBottom: 6 }}>케미 랭킹</S.CardTitle>
      {mates.map((m, i) => (
        <S.ListRow key={m.playerId}>
          <S.RankCircle $first={i === 0}>{i + 1}</S.RankCircle>
          <S.RowMain>
            <S.RowTitle $bold>
              <Link href={`/player/${m.playerId}`} style={{ color: "inherit" }}>
                {m.name}
              </Link>
            </S.RowTitle>
            <S.RowSub>
              {m.games}경기 {recordText(m)}
            </S.RowSub>
          </S.RowMain>
          <S.RowEnd $big>{m.winRate}%</S.RowEnd>
        </S.ListRow>
      ))}
      <S.Muted style={{ marginTop: 10, fontSize: 12 }}>
        같은 팀으로 3경기 이상 뛴 동료 · 함께 뛴 경기 승률순
      </S.Muted>
    </S.Card>
  );
}
