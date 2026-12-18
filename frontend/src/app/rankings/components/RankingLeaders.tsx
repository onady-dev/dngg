"use client";

import Link from "next/link";
import styled from "styled-components";
import { PlayerRanking } from "@/types/player";
import ProLock from "@/app/components/ProLock";
import { SAMPLE_RANKING } from "@/lib/planSamples";

export interface RankingCategory {
  id: number;
  name: string;
  value: number;
  players: PlayerRanking[];
}

interface Props {
  rankings: RankingCategory[];
  tab: "total" | "average";
  selectedId: number | null;
  onSelect: (id: number) => void;
  // 무료 플랜 응답: 서버가 부문별 톱3 후보만 내려준다. 톱3 카드는 그대로 보이고
  // 전체 순위표는 샘플 데이터 블러로 잠근다.
  locked?: boolean;
}

const EFFICIENCY_NAME = "공헌도(EFF)";
export const EFFICIENCY_ITEM_ID = -2;

// 파울·턴오버 등 적을수록 좋은 항목은 일일 기록처럼 톱3에서 뺀다.
const isNegative = (ranking: RankingCategory) =>
  ranking.value < 0 || ["파울", "턴오버"].includes(ranking.name.trim());

export const leaderCategories = (rankings: RankingCategory[]) =>
  rankings.filter((ranking) => !isNegative(ranking));

const RankingLeaders = ({
  rankings,
  tab,
  selectedId,
  onSelect,
  locked = false,
}: Props) => {
  const categories = leaderCategories(rankings);
  if (categories.length === 0) return null;

  const selected =
    categories.find((c) => c.id === selectedId) ??
    categories.find((c) => c.id === EFFICIENCY_ITEM_ID) ??
    categories[0];

  const valueOf = (player: PlayerRanking) =>
    (tab === "total" ? player.totalCount : player.avgPerGame) ?? 0;

  const format = (category: RankingCategory, value: number) => {
    const isEff = category.name === EFFICIENCY_NAME;
    const text = tab === "average" || isEff ? value.toFixed(1) : String(value);
    if (isEff) return text;
    const unit =
      category.name === "득점" || category.name === "승점" ? "점" : "회";
    return `${text}${unit}`;
  };

  const sortPlayers = (category: RankingCategory) =>
    [...category.players].sort((a, b) => valueOf(b) - valueOf(a));

  // 잠금 상태의 순위표는 실제 값이 아니라 샘플로 그린다(응답에 전체 순위가 없다).
  const listCategory = locked
    ? { ...SAMPLE_RANKING, name: selected.name }
    : selected;
  const ranking = sortPlayers(listCategory);
  const max = ranking.length > 0 ? valueOf(ranking[0]) : 0;

  const fullList = (
    <>
      <Subtitle aria-live="polite">{selected.name} 전체 순위</Subtitle>
      <List>
        <ListHead aria-hidden="true">
          <span>순위</span>
          <span>선수</span>
          <DesktopOnly>등번호</DesktopOnly>
          <DesktopOnly>경기</DesktopOnly>
          <span />
          <span>{tab === "total" ? "합계" : "게임당"}</span>
        </ListHead>
        <ol>
          {ranking.map((player) => {
            const value = valueOf(player);
            const rank =
              1 + ranking.filter((other) => valueOf(other) > value).length;
            const percent = max > 0 ? Math.max(0, (value / max) * 100) : 0;
            return (
              <li key={player.playerId}>
                <Row href={`/player/${player.playerId}`}>
                  <RankNumber $top={rank <= 3}>{rank}</RankNumber>
                  <NameCell>
                    <Ellipsis>{player.playerName}</Ellipsis>
                    {player.number && (
                      <MobileBadge>#{player.number}</MobileBadge>
                    )}
                  </NameCell>
                  <DesktopOnly $muted>
                    {player.number ? `#${player.number}` : "-"}
                  </DesktopOnly>
                  <DesktopOnly $muted>{player.gamesPlayed ?? 0}경기</DesktopOnly>
                  <Track aria-hidden="true">
                    <Bar $best={rank === 1} style={{ width: `${percent}%` }} />
                  </Track>
                  <Value>{format(listCategory, value)}</Value>
                </Row>
              </li>
            );
          })}
        </ol>
      </List>
    </>
  );

  return (
    <Section aria-labelledby="ranking-leaders-title">
      <Title id="ranking-leaders-title">부문별 톱3</Title>
      <Grid>
        {categories.map((category) => {
          const top = sortPlayers(category)
            .filter((player) => valueOf(player) > 0)
            .slice(0, 3);
          const active = category.id === selected.id;
          return (
            <Category
              key={category.id}
              type="button"
              $active={active}
              aria-pressed={active}
              onClick={() => onSelect(category.id)}
            >
              <CategoryLabel $active={active}>{category.name}</CategoryLabel>
              {top.length === 0 && <Leader>기록 없음</Leader>}
              {top.map((player, i) => (
                <Leader key={player.playerId} $first={i === 0}>
                  <Ellipsis>{player.playerName}</Ellipsis>
                  <span>{format(category, valueOf(player))}</span>
                </Leader>
              ))}
            </Category>
          );
        })}
      </Grid>

      {locked ? (
        <ProLock
          placement="rankings_table"
          message="전체 순위는 프로에서 볼 수 있어요"
        >
          {fullList}
        </ProLock>
      ) : (
        fullList
      )}
      <Hint>
        카드를 누르면 해당 부문 전체 순위를 볼 수 있습니다. 선수 이름을 누르면
        상세 기록으로 이동합니다.
      </Hint>
    </Section>
  );
};

const Section = styled.section`
  color: #0f172a;
  font-variant-numeric: tabular-nums;
`;

const Title = styled.h2`
  margin: 0 4px 10px;
  font-size: 16px;
  font-weight: 700;
`;

const Grid = styled.div`
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;

  @media (min-width: 768px) {
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 8px;
  }
`;

const Category = styled.button<{ $active: boolean }>`
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  padding: 7px 9px;
  border: 1px solid ${({ $active }) => ($active ? "#2563eb" : "#e2e8f0")};
  border-radius: 8px;
  background: ${({ $active }) => ($active ? "#eff6ff" : "white")};
  color: inherit;
  text-align: left;
  cursor: pointer;

  &:focus-visible {
    outline: 2px solid #2563eb;
    outline-offset: 1px;
  }

  @media (min-width: 768px) {
    padding: 9px 12px;
  }
`;

const Ellipsis = styled.span`
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const CategoryLabel = styled(Ellipsis)<{ $active: boolean }>`
  max-width: 100%;
  font-size: 12px;
  font-weight: 600;
  line-height: 16px;
  color: ${({ $active }) => ($active ? "#1d4ed8" : "#475569")};
`;

const Leader = styled.span<{ $first?: boolean }>`
  display: flex;
  justify-content: space-between;
  gap: 4px;
  width: 100%;
  font-size: 13px;
  font-weight: ${({ $first }) => ($first ? 700 : 400)};
  line-height: 18px;
`;

const Subtitle = styled.h3`
  margin: 18px 4px 6px;
  font-size: 15px;
  font-weight: 700;

  @media (min-width: 768px) {
    margin: 28px 0 8px;
    font-size: 16px;
  }
`;

// 모바일: 순위 · 이름(+등번호) · 막대 · 값 / 데스크톱: 등번호·경기 열 추가
const columns = `
  grid-template-columns: 20px 84px minmax(0, 1fr) 56px;
  gap: 8px;

  @media (min-width: 768px) {
    grid-template-columns: 40px 160px 72px 72px minmax(0, 1fr) 96px;
    gap: 12px;
    padding: 0 16px;
  }
`;

const List = styled.div`
  @media (min-width: 768px) {
    overflow: hidden;
    border: 1px solid #e2e8f0;
    border-radius: 10px;

    li {
      border-top: 1px solid #e2e8f0;
    }
  }
`;

const ListHead = styled.div`
  display: none;

  @media (min-width: 768px) {
    display: grid;
    ${columns}
    align-items: center;
    height: 36px;
    background: #f1f5f9;
    font-size: 12px;
    font-weight: 600;
    color: #475569;

    & > :first-child {
      text-align: center;
    }
    & > :nth-child(3),
    & > :nth-child(4) {
      text-align: center;
    }
    & > :last-child {
      text-align: right;
    }
  }
`;

const Row = styled(Link)`
  display: grid;
  ${columns}
  align-items: center;
  height: 36px;
  padding: 0 4px;
  font-size: 13px;
  font-weight: 600;
  color: #0f172a;

  &:hover {
    background: #f8fafc;
  }

  &:focus-visible {
    outline: 2px solid #2563eb;
    outline-offset: -2px;
  }

  @media (min-width: 768px) {
    height: 42px;
    font-size: 14px;
  }
`;

const RankNumber = styled.span<{ $top: boolean }>`
  text-align: center;
  font-weight: 400;
  color: #475569;

  @media (min-width: 768px) {
    font-weight: ${({ $top }) => ($top ? 700 : 400)};
    color: ${({ $top }) => ($top ? "#1d4ed8" : "#475569")};
  }
`;

const NameCell = styled.span`
  display: flex;
  align-items: baseline;
  gap: 4px;
  min-width: 0;
`;

const MobileBadge = styled.span`
  flex: none;
  font-size: 11px;
  font-weight: 400;
  color: #64748b;

  @media (min-width: 768px) {
    display: none;
  }
`;

const DesktopOnly = styled.span<{ $muted?: boolean }>`
  display: none;

  @media (min-width: 768px) {
    display: block;
    text-align: center;
    font-weight: ${({ $muted }) => ($muted ? 400 : 600)};
    color: ${({ $muted }) => ($muted ? "#64748b" : "inherit")};
  }
`;

const Track = styled.span`
  height: 12px;
  overflow: hidden;
  border-radius: 2px;
  background: #f1f5f9;
`;

const Bar = styled.span<{ $best: boolean }>`
  display: block;
  height: 100%;
  background: ${({ $best }) => ($best ? "#1d4ed8" : "#93c5fd")};
`;

const Value = styled.span`
  text-align: right;
  font-weight: 700;
`;

const Hint = styled.p`
  margin: 12px 4px 0;
  font-size: 12px;
  line-height: 1.5;
  color: #475569;

  @media (min-width: 768px) {
    margin: 12px 0 0;
    font-size: 13px;
  }
`;

export default RankingLeaders;
