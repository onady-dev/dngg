"use client";

import styled from 'styled-components';
import { GameSummary } from '../types';

interface Props {
  games: GameSummary[];
  loading: boolean;
}

const GameSummaryCards = ({ games, loading }: Props) => {
  if (loading) {
    return <PlaceholderText>경기 요약을 불러오는 중…</PlaceholderText>;
  }
  if (games.length === 0) {
    return null;
  }

  // 모바일·데스크톱 모두 두 줄짜리 작은 카드: 이긴 팀 굵게, 진행 중은 파란 테두리
  return (
    <Strip $fits={games.length <= 3}>
      {games.map((game) => (
        <GameCard key={game.id} $live={game.status === 'IN_PROGRESS'}>
          <Team $winner={game.homeScore > game.awayScore}>
            <TeamName>{game.homeTeamName || '홈'}</TeamName>
            <span>{game.homeScore}</span>
          </Team>
          <Team $winner={game.awayScore > game.homeScore}>
            <TeamName>{game.awayTeamName || '어웨이'}</TeamName>
            <span>{game.awayScore}</span>
          </Team>
          {game.status === 'IN_PROGRESS' && <LiveText>진행 중</LiveText>}
        </GameCard>
      ))}
    </Strip>
  );
};

const Strip = styled.div<{ $fits: boolean }>`
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: ${({ $fits }) => ($fits ? 'minmax(0, 1fr)' : '30%')};
  gap: 6px;
  overflow-x: auto;
  padding: 0 8px 8px;

  @media (min-width: 768px) {
    grid-auto-flow: row;
    grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
    gap: 8px;
    padding: 0;
    margin-bottom: 20px;
  }
`;

const GameCard = styled.div<{ $live: boolean }>`
  padding: 5px 10px;
  border: 1px solid ${({ $live }) => ($live ? '#2563eb' : '#e2e8f0')};
  border-radius: 8px;

  @media (min-width: 768px) {
    padding: 8px 14px;
    border-radius: 10px;
  }
`;

const Team = styled.div<{ $winner: boolean }>`
  display: flex;
  justify-content: space-between;
  gap: 6px;
  font-size: 13px;
  line-height: 18px;
  font-variant-numeric: tabular-nums;
  font-weight: ${({ $winner }) => ($winner ? 700 : 400)};
  color: ${({ $winner }) => ($winner ? '#0f172a' : '#64748b')};

  @media (min-width: 768px) {
    font-size: 14px;
    line-height: 22px;
  }
`;

const TeamName = styled.span`
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const LiveText = styled.span`
  font-size: 11px;
  font-weight: 600;
  color: #1d4ed8;
`;

const PlaceholderText = styled.p`
  margin-bottom: 1rem;

  @media (max-width: 767px) {
    padding: 0 12px;
  }

  font-size: 0.875rem;
  color: #64748b;
`;

export default GameSummaryCards;
