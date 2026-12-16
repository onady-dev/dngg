"use client";

import React, { useMemo } from "react";
import { GameRecord } from "./types";
import * as S from "./styles/PlayerDetailStyles";
import { roundEfficiency } from "@/lib/efficiency";

interface Props {
  records: GameRecord[];
  logItemNames: string[];
}

// 경기별 전체 기록 표(합계·게임당 평균 포함). 최근 경기 카드에서 펼쳐 본다.
export default function FullRecordTable({ records, logItemNames }: Props) {
  const totals = useMemo(() => {
    const t: Record<string, number> = {};
    logItemNames.forEach((name) => (t[name] = 0));
    records.forEach((r) =>
      r.logs.forEach((log) => {
        t[log.name] = (t[log.name] ?? 0) + log.count;
      }),
    );
    return t;
  }, [records, logItemNames]);

  const n = records.length;
  const totalScore = records.reduce((s, r) => s + r.totalScore, 0);
  const totalEff = roundEfficiency(records.reduce((s, r) => s + r.efficiency, 0));
  const avgScore = n > 0 ? totalScore / n : 0;
  const avgEff = n > 0 ? roundEfficiency(totalEff / n) : 0;

  return (
    <S.TableContainer>
      <S.Table>
        <thead>
          <tr>
            <S.Th isFirst>게임 정보</S.Th>
            <S.Th>득점</S.Th>
            <S.Th>공헌도(EFF)</S.Th>
            {logItemNames.map((name) => (
              <S.Th key={name}>{name}</S.Th>
            ))}
          </tr>
        </thead>
        <tbody>
          <S.SummaryRow>
            <S.Td isFirst highlight>
              <S.GameName>전체 기록</S.GameName>
            </S.Td>
            <S.Td highlight>
              <S.StatValue isPositive={totalScore >= 0}>{totalScore}점</S.StatValue>
            </S.Td>
            <S.Td highlight>
              <S.StatValue isPositive={totalEff > 0} isNeutral={totalEff === 0}>
                {totalEff.toFixed(1)}
              </S.StatValue>
            </S.Td>
            {logItemNames.map((name) => (
              <S.Td key={name} highlight>
                <S.StatValue isPositive={totals[name] > 0} isNeutral={totals[name] === 0}>
                  {totals[name] > 0 ? `${totals[name]}회` : "-"}
                </S.StatValue>
              </S.Td>
            ))}
          </S.SummaryRow>
          <S.AverageRow>
            <S.Td isFirst highlight>
              <S.GameName>게임당 평균</S.GameName>
            </S.Td>
            <S.Td highlight>
              <S.StatValue isPositive={avgScore >= 0}>{avgScore.toFixed(1)}점</S.StatValue>
            </S.Td>
            <S.Td highlight>
              <S.StatValue isPositive={avgEff > 0} isNeutral={avgEff === 0}>
                {avgEff.toFixed(1)}
              </S.StatValue>
            </S.Td>
            {logItemNames.map((name) => {
              const avg = n > 0 ? totals[name] / n : 0;
              return (
                <S.Td key={name} highlight>
                  <S.StatValue isPositive={avg > 0} isNeutral={avg === 0}>
                    {avg > 0 ? `${avg.toFixed(1)}회` : "-"}
                  </S.StatValue>
                </S.Td>
              );
            })}
          </S.AverageRow>
          {records.map((record) => (
            <tr key={record.gameId}>
              <S.Td isFirst>
                <S.GameName>{record.gameName}</S.GameName>
                <div>{record.gameDate}</div>
              </S.Td>
              <S.Td>
                <S.StatValue
                  isPositive={record.totalScore > 0}
                  isNeutral={record.totalScore === 0}
                >
                  {record.totalScore}점
                </S.StatValue>
              </S.Td>
              <S.Td>
                <S.StatValue
                  isPositive={record.efficiency > 0}
                  isNeutral={record.efficiency === 0}
                >
                  {record.efficiency.toFixed(1)}
                </S.StatValue>
              </S.Td>
              {logItemNames.map((name) => {
                const stat = record.logs.find((log) => log.name === name);
                return (
                  <S.Td key={name}>
                    <S.StatValue isPositive={(stat?.count ?? 0) > 0} isNeutral={!stat}>
                      {stat ? `${stat.count}회` : "-"}
                    </S.StatValue>
                  </S.Td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </S.Table>
    </S.TableContainer>
  );
}
