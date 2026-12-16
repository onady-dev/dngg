"use client";

import styled, { css } from "styled-components";
import { GameResultLetter } from "../types";

export const ACCENT = "#2563eb";

const RESULT_COLORS: Record<GameResultLetter, { bg: string; fg: string }> = {
  W: { bg: "#dbeafe", fg: "#1d4ed8" },
  L: { bg: "#fee2e2", fg: "#b91c1c" },
  D: { bg: "#e2e8f0", fg: "#334155" },
};

// 선수 리포트는 모바일 한 열 구성이라 데스크톱에서도 폭을 제한한다.
export const Column = styled.div`
  max-width: 560px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 14px;
  color: #0f172a;
`;

// 시안 상단의 [시즌 ▾][선수 전환 ▾] 한 줄
export const TopBar = styled.div`
  display: flex;
  gap: 8px;
  align-items: center;
`;

export const StateBox = styled.div`
  min-height: 40vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;

  h2 {
    margin: 0 0 12px;
    font-size: 22px;
    font-weight: 700;
    color: #0f172a;
  }
  p {
    margin: 0;
    color: #64748b;
  }
`;

export const Card = styled.section`
  background: #fff;
  border: 1px solid #e2e8f0;
  border-radius: 16px;
  padding: 18px 16px;
`;

export const CardTitle = styled.h2`
  margin: 0 0 12px;
  font-size: 17px;
  font-weight: 700;
`;

export const CardSub = styled.p`
  margin: -8px 0 14px;
  font-size: 12px;
  color: #64748b;
`;

export const Muted = styled.p`
  margin: 0;
  font-size: 13px;
  color: #64748b;
`;

/* 히어로 */
export const Hero = styled.div`
  padding: 4px 4px 0;
`;

export const HeroMeta = styled.div`
  font-size: 13px;
  font-weight: 700;
  color: ${ACCENT};
`;

export const HeroTitle = styled.h1`
  margin: 6px 0 8px;
  font-size: 26px;
  font-weight: 900;
  line-height: 1.3;
  word-break: keep-all;
`;

export const HeroText = styled.p`
  margin: 0;
  font-size: 14px;
  line-height: 1.7;
  color: #475569;
  word-break: keep-all;
`;

/* 팀 공헌 지수 */
export const IndexHead = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
`;

export const IndexLabel = styled.div`
  font-size: 12px;
  font-weight: 700;
  color: #64748b;
`;

export const IndexRank = styled.div`
  font-size: 13px;
  color: #64748b;
  margin-top: 2px;
`;

export const OvrBadge = styled.div`
  text-align: center;
  background: ${ACCENT};
  color: #fff;
  border-radius: 12px;
  padding: 6px 14px;

  small {
    display: block;
    font-size: 11px;
    font-weight: 500;
    opacity: 0.9;
  }
  strong {
    display: block;
    font-size: 30px;
    font-weight: 900;
    line-height: 1;
  }
`;

export const Legend = styled.div`
  display: flex;
  justify-content: center;
  gap: 16px;
  font-size: 12px;
  color: #64748b;
  margin-top: 4px;

  span {
    display: flex;
    align-items: center;
    gap: 6px;
  }
`;

export const LegendSolid = styled.i`
  width: 14px;
  height: 3px;
  background: ${ACCENT};
`;

export const LegendDashed = styled.i`
  width: 14px;
  border-top: 2px dashed #94a3b8;
`;

export const PrimaryButton = styled.button`
  width: 100%;
  height: 48px;
  margin-top: 14px;
  border: 0;
  border-radius: 12px;
  background: #0f172a;
  color: #fff;
  font-size: 15px;
  font-weight: 700;
  cursor: pointer;

  &:disabled {
    opacity: 0.6;
    cursor: default;
  }
`;

export const GhostButton = styled.button`
  width: 100%;
  height: 44px;
  margin-top: 12px;
  border: 1px solid #e2e8f0;
  background: #fff;
  border-radius: 10px;
  font-size: 14px;
  color: #334155;
  cursor: pointer;
`;

/* 시즌 성적표 */
export const TileGrid = styled.div<{ $cols?: number }>`
  display: grid;
  grid-template-columns: repeat(${({ $cols = 3 }) => $cols}, minmax(0, 1fr));
  gap: 8px;
`;

export const Tile = styled.div`
  background: #f8fafc;
  border-radius: 12px;
  padding: 10px;
  min-width: 0;
`;

export const TileKey = styled.div`
  font-size: 11px;
  color: #64748b;
`;

export const TileValue = styled.div`
  font-size: 20px;
  font-weight: 900;
  margin-top: 2px;
  white-space: nowrap;
`;

export const TileSub = styled.div`
  font-size: 11px;
  color: #64748b;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`;

export const FormTitle = styled.div`
  font-size: 13px;
  font-weight: 700;
  margin: 16px 0 8px;

  span {
    font-weight: 400;
    color: #64748b;
    font-size: 12px;
  }
`;

export const FormRow = styled.div`
  display: flex;
  gap: 4px;
`;

const resultChip = (r: GameResultLetter) => css`
  background: ${RESULT_COLORS[r].bg};
  color: ${RESULT_COLORS[r].fg};
`;

export const FormChip = styled.span<{ $result: GameResultLetter }>`
  flex: 1;
  max-width: 48px;
  height: 30px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
  ${({ $result }) => resultChip($result)}
`;

/* 팀 안에서의 비중 */
export const ShareRow = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  & + & {
    margin-top: 10px;
  }
`;

export const ShareLabel = styled.span`
  width: 64px;
  font-size: 13px;
  color: #334155;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

export const ShareTrack = styled.div`
  flex: 1;
  height: 10px;
  background: #f1f5f9;
  border-radius: 5px;
`;

export const ShareFill = styled.div<{ $pct: number; $strong: boolean }>`
  width: ${({ $pct }) => Math.max(0, Math.min(100, $pct))}%;
  height: 10px;
  border-radius: 5px;
  background: ${({ $strong }) => ($strong ? ACCENT : "#94a3b8")};
`;

export const ShareValue = styled.span`
  width: 40px;
  text-align: right;
  font-size: 13px;
  font-weight: 700;
`;

/* 리스트 행 (케미·최근 경기) */
export const ListRow = styled.div`
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 0;
  border-bottom: 1px solid #f1f5f9;
`;

export const RankCircle = styled.span<{ $first: boolean }>`
  flex: none;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  font-size: 13px;
  font-weight: 900;
  display: flex;
  align-items: center;
  justify-content: center;
  background: ${({ $first }) => ($first ? ACCENT : "#f1f5f9")};
  color: ${({ $first }) => ($first ? "#fff" : "#334155")};
`;

export const ResultBadge = styled.span<{ $result: GameResultLetter | null }>`
  flex: none;
  width: 28px;
  height: 28px;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
  ${({ $result }) =>
    $result
      ? resultChip($result)
      : css`
          background: #f1f5f9;
          color: #94a3b8;
        `}
`;

export const RowMain = styled.div`
  flex: 1;
  min-width: 0;
`;

export const RowTitle = styled.div<{ $bold?: boolean }>`
  font-size: ${({ $bold }) => ($bold ? 15 : 14)}px;
  font-weight: ${({ $bold }) => ($bold ? 700 : 500)};
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

export const RowSub = styled.div`
  font-size: 12px;
  color: #64748b;
`;

export const RowEnd = styled.span<{ $big?: boolean }>`
  flex: none;
  font-size: ${({ $big }) => ($big ? 17 : 14)}px;
  font-weight: ${({ $big }) => ($big ? 900 : 700)};
`;

/* 최근 경기 행 */
export const GameMeta = styled.div`
  font-size: 12px;
  color: #64748b;
`;

export const Matchup = styled.div`
  display: flex;
  align-items: baseline;
  gap: 6px;
  margin-top: 2px;
  min-width: 0;
`;

export const TeamName = styled.span<{ $mine: boolean }>`
  font-size: 15px;
  font-weight: ${({ $mine }) => ($mine ? 800 : 500)};
  color: ${({ $mine }) => ($mine ? ACCENT : "#334155")};
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
`;

export const MatchScore = styled.span`
  flex: none;
  font-size: 15px;
  font-weight: 900;
  color: #0f172a;
  font-variant-numeric: tabular-nums;
`;

export const StatLine = styled.div`
  margin-top: 4px;
  font-size: 12px;
  line-height: 1.5;
  color: #64748b;
  word-break: keep-all;
`;

export const PointsEnd = styled.div`
  flex: none;
  text-align: right;

  strong {
    display: block;
    font-size: 20px;
    font-weight: 900;
    line-height: 1.1;
  }
  small {
    font-size: 11px;
    color: #64748b;
  }
`;
