"use client";

import { useState } from 'react';
import Link from 'next/link';
import styled from 'styled-components';
import { PlayerRecord } from '../types';
import { compareByRank, StatDef } from '../stats';

interface Props {
  records: PlayerRecord[];
  stats: StatDef[];
}

const StatLeaders = ({ records, stats }: Props) => {
  const [selectedKey, setSelectedKey] = useState('efficiency');
  const categories = stats.filter((stat) => stat.isLeaderCategory);
  const selected =
    categories.find((stat) => stat.key === selectedKey) ?? categories[0];

  const sortBy = (stat: StatDef) =>
    [...records].sort(
      (a, b) => stat.get(b) - stat.get(a) || compareByRank(a, b),
    );

  const ranking = sortBy(selected);
  const max = selected.get(ranking[0]);

  return (
    <Section aria-labelledby="daily-leaders-title">
      <Title id="daily-leaders-title">부문별 톱3</Title>
      <Grid>
        {categories.map((stat) => {
          const top = sortBy(stat)
            .filter((record) => stat.get(record) > 0)
            .slice(0, 3);
          const active = stat.key === selected.key;
          return (
            <Category
              key={stat.key}
              type="button"
              $active={active}
              aria-pressed={active}
              onClick={() => setSelectedKey(stat.key)}
            >
              <CategoryLabel $active={active}>{stat.label}</CategoryLabel>
              {top.length === 0 && <Leader>기록 없음</Leader>}
              {top.map((record, i) => (
                <Leader key={record.id} $first={i === 0}>
                  <Ellipsis>{record.name}</Ellipsis>
                  <span>{stat.format(stat.get(record))}</span>
                </Leader>
              ))}
            </Category>
          );
        })}
      </Grid>

      <Subtitle aria-live="polite">{selected.label} 전체 순위</Subtitle>
      <ol>
        {ranking.map((record) => {
          const value = selected.get(record);
          const rank =
            1 + ranking.filter((other) => selected.get(other) > value).length;
          const percent = max > 0 ? Math.max(0, (value / max) * 100) : 0;
          return (
            <li key={record.id}>
              <RankingRow href={`/player/${record.id}`}>
                <RankNumber>{rank}</RankNumber>
                <Ellipsis>{record.name}</Ellipsis>
                <Track aria-hidden="true">
                  <Bar $best={rank === 1} style={{ width: `${percent}%` }} />
                </Track>
                <Value>{selected.format(value)}</Value>
              </RankingRow>
            </li>
          );
        })}
      </ol>
    </Section>
  );
};

const Section = styled.section`
  padding: 14px 8px 24px;
  border-top: 8px solid #f1f5f9;
  color: #0f172a;

  @media (min-width: 768px) {
    padding: 0;
    border-top: none;
  }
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
`;

const Category = styled.button<{ $active: boolean }>`
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  padding: 7px 9px;
  border: 1px solid ${({ $active }) => ($active ? '#2563eb' : '#e2e8f0')};
  border-radius: 8px;
  background: ${({ $active }) => ($active ? '#eff6ff' : 'white')};
  color: inherit;
  text-align: left;

  &:focus-visible {
    outline: 2px solid #2563eb;
    outline-offset: 1px;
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
  color: ${({ $active }) => ($active ? '#1d4ed8' : '#475569')};
`;

const Leader = styled.span<{ $first?: boolean }>`
  display: flex;
  justify-content: space-between;
  gap: 4px;
  width: 100%;
  font-size: 13px;
  font-weight: ${({ $first }) => ($first ? 700 : 400)};
  line-height: 18px;
  font-variant-numeric: tabular-nums;
`;

const Subtitle = styled.h3`
  margin: 18px 4px 6px;
  font-size: 15px;
  font-weight: 700;
`;

const RankingRow = styled(Link)`
  display: grid;
  grid-template-columns: 20px 52px minmax(0, 1fr) 36px;
  align-items: center;
  gap: 8px;
  height: 32px;
  padding: 0 4px;
  font-size: 13px;
  font-weight: 600;

  &:focus-visible {
    outline: 2px solid #2563eb;
  }
`;

const RankNumber = styled.span`
  text-align: center;
  font-weight: 400;
  color: #475569;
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
  background: ${({ $best }) => ($best ? '#1d4ed8' : '#93c5fd')};
`;

const Value = styled.span`
  text-align: right;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
`;

export default StatLeaders;
