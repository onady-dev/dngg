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

  return (
    <>
      <MobileStrip $fits={games.length <= 3}>
        {games.map((game) => (
          <MobileCard key={game.id} $live={game.status === 'IN_PROGRESS'}>
            <MobileTeam $winner={game.homeScore > game.awayScore}>
              <MobileName>{game.homeTeamName || '홈'}</MobileName>
              <span>{game.homeScore}</span>
            </MobileTeam>
            <MobileTeam $winner={game.awayScore > game.homeScore}>
              <MobileName>{game.awayTeamName || '어웨이'}</MobileName>
              <span>{game.awayScore}</span>
            </MobileTeam>
            {game.status === 'IN_PROGRESS' && <LiveText>진행 중</LiveText>}
          </MobileCard>
        ))}
      </MobileStrip>
      <CardsRow>
        {games.map((game) => (
          <Card key={game.id}>
            {game.status === 'IN_PROGRESS' && <Badge>진행 중</Badge>}
            <TeamRow>
              <TeamName>{game.homeTeamName || '홈'}</TeamName>
              <Score>
                {game.homeScore}
                <Colon>:</Colon>
                {game.awayScore}
              </Score>
              <TeamName>{game.awayTeamName || '어웨이'}</TeamName>
            </TeamRow>
          </Card>
        ))}
      </CardsRow>
    </>
  );
};

const MobileStrip = styled.div<{ $fits: boolean }>`
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: ${({ $fits }) => ($fits ? 'minmax(0, 1fr)' : '30%')};
  gap: 6px;
  overflow-x: auto;
  padding: 0 8px 8px;

  @media (min-width: 768px) {
    display: none;
  }
`;

const MobileCard = styled.div<{ $live: boolean }>`
  padding: 5px 10px;
  border: 1px solid ${({ $live }) => ($live ? '#2563eb' : '#e2e8f0')};
  border-radius: 8px;
`;

const MobileTeam = styled.div<{ $winner: boolean }>`
  display: flex;
  justify-content: space-between;
  gap: 6px;
  font-size: 13px;
  line-height: 18px;
  font-variant-numeric: tabular-nums;
  font-weight: ${({ $winner }) => ($winner ? 700 : 400)};
  color: ${({ $winner }) => ($winner ? '#0f172a' : '#64748b')};
`;

const MobileName = styled.span`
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

const CardsRow = styled.div`
  display: none;
  gap: 0.75rem;
  padding-bottom: 0.5rem;
  margin-bottom: 1rem;

  @media (min-width: 768px) {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  }
`;

const Card = styled.div`
  position: relative;
  flex: 0 0 auto;
  min-width: 220px;
  padding: 1rem;
  border: 1px solid #e2e8f0;
  border-radius: 0.5rem;
  background: white;
`;

const Badge = styled.span`
  position: absolute;
  top: 0.5rem;
  right: 0.5rem;
  padding: 0.125rem 0.5rem;
  border-radius: 9999px;
  background: #dbeafe;
  color: #1d4ed8;
  font-size: 0.6875rem;
  font-weight: 600;
`;

const TeamRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
`;

const TeamName = styled.span`
  flex: 1;
  font-size: 0.875rem;
  font-weight: 500;
  color: #1e293b;
  text-align: center;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const Score = styled.span`
  display: flex;
  align-items: center;
  gap: 0.25rem;
  font-size: 1.25rem;
  font-weight: 700;
  color: #0f172a;
`;

const Colon = styled.span`
  color: #94a3b8;
  font-weight: 400;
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
