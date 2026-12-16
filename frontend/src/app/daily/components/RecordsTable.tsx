"use client";

import Link from 'next/link';
import styled from 'styled-components';
import { PlayerRecord } from '../types';
import { StatDef } from '../stats';
import { useBoxScore } from '../useBoxScore';

interface Props {
  records: PlayerRecord[];
  stats: StatDef[]; // 모바일 표와 같은 buildStats 순서·구성
  loading: boolean;
}

// 데스크톱은 폭이 넉넉해 풀네임을 쓰되, 긴 두 항목만 약칭으로 맞춘다.
const headLabel = (stat: StatDef) =>
  stat.key === 'efficiency' || stat.key === 'freeThrow'
    ? stat.short
    : stat.label;

const RecordsTable = ({ records, stats, loading }: Props) => {
  const { sort, sorted, rankById, toggleSort, isBest } = useBoxScore(
    records,
    stats,
  );

  if (loading) {
    return <PlaceholderText>기록을 불러오는 중…</PlaceholderText>;
  }
  if (records.length === 0) {
    return <EmptyText>이 날짜에 기록된 선수가 없습니다.</EmptyText>;
  }

  return (
    <section aria-label="선수별 전체 기록">
      <Scroller>
        <Table>
          <thead>
            <tr>
              <NameHead scope="col">선수</NameHead>
              {stats.map((stat) => {
                const active = sort?.key === stat.key;
                return (
                  <th
                    key={stat.key}
                    scope="col"
                    aria-sort={
                      active ? (sort.desc ? 'descending' : 'ascending') : 'none'
                    }
                  >
                    <SortButton
                      type="button"
                      $active={active}
                      onClick={() => toggleSort(stat.key)}
                      aria-label={`${stat.label} 정렬`}
                      title={stat.label}
                    >
                      {headLabel(stat)}
                      {active && (
                        <SortMark aria-hidden="true">
                          {sort.desc ? '▼' : '▲'}
                        </SortMark>
                      )}
                    </SortButton>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {sorted.map((record) => {
              const rank = rankById.get(record.id) ?? 0;
              return (
                <tr key={record.id}>
                  <NameCell scope="row">
                    <PlayerLink href={`/player/${record.id}`}>
                      <Rank $top={rank <= 3}>{rank}</Rank>
                      <Name>{record.name}</Name>
                    </PlayerLink>
                  </NameCell>
                  {stats.map((stat) => {
                    const value = stat.get(record);
                    return (
                      <StatCell
                        key={stat.key}
                        $best={isBest(stat, value)}
                        $muted={value === 0}
                        $strong={
                          stat.key === 'efficiency' || stat.key === 'total'
                        }
                      >
                        {value === 0 ? '-' : stat.format(value)}
                      </StatCell>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </Table>
      </Scroller>
      <Hint>
        파란 숫자는 그날 1위 기록입니다.
        {stats.some((stat) => stat.key === 'freeThrow') &&
          ' FT는 자유투 득점입니다.'}{' '}
        항목 이름을 누르면 정렬되고, 순위 번호는 정렬과 관계없이 승점 → EFF →
        득점 기준으로 고정됩니다.
      </Hint>
    </section>
  );
};

const Scroller = styled.div`
  overflow-x: auto;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
`;

const Table = styled.table`
  width: 100%;
  min-width: 720px;
  border-collapse: separate;
  border-spacing: 0;
  font-variant-numeric: tabular-nums;

  th,
  td {
    padding: 0;
    border-bottom: 1px solid #e2e8f0;
    border-right: 1px solid #e9eef4;
    background: white;
  }

  /* 열 경계선은 가로줄보다 옅게, 선수 이름 열만 가로줄과 같은 진하기로 구분한다 */
  tr > :first-child {
    border-right-color: #e2e8f0;
  }

  tr > :last-child {
    border-right: none;
  }

  thead th {
    background: #f1f5f9;
  }

  tbody tr:last-child th,
  tbody tr:last-child td {
    border-bottom: none;
  }

  tbody tr:hover th,
  tbody tr:hover td {
    background: #f8fafc;
  }
`;

const NameHead = styled.th`
  && {
    position: sticky;
    left: 0;
    z-index: 2;
    width: 140px;
    padding-left: 12px;
    text-align: left;
    font-size: 12px;
    font-weight: 600;
    color: #475569;
  }
`;

const SortButton = styled.button<{ $active: boolean }>`
  position: relative;
  display: block;
  width: 100%;
  min-width: 48px;
  height: 40px;
  padding: 0 6px;
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
  color: ${({ $active }) => ($active ? '#1d4ed8' : '#475569')};
  cursor: pointer;

  &:hover {
    color: #1d4ed8;
  }

  &:focus-visible {
    outline: 2px solid #2563eb;
    outline-offset: -2px;
  }
`;

const SortMark = styled.span`
  margin-left: 2px;
  font-size: 9px;
`;

const NameCell = styled.th`
  position: sticky;
  left: 0;
  z-index: 1;
  text-align: left;
`;

const PlayerLink = styled(Link)`
  display: flex;
  align-items: center;
  gap: 6px;
  height: 44px;
  padding: 0 8px;
  color: #0f172a;

  &:hover {
    color: #1d4ed8;
  }

  &:focus-visible {
    outline: 2px solid #2563eb;
    outline-offset: -2px;
  }
`;

const Rank = styled.span<{ $top: boolean }>`
  flex: none;
  width: 20px;
  font-size: 12px;
  font-weight: 600;
  text-align: center;
  color: ${({ $top }) => ($top ? '#1d4ed8' : '#64748b')};
`;

const Name = styled.span`
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 14px;
  font-weight: 600;
`;

const StatCell = styled.td<{
  $best: boolean;
  $muted: boolean;
  $strong: boolean;
}>`
  text-align: center;
  font-size: 14px;
  font-weight: ${({ $best, $strong }) => ($best || $strong ? 700 : 400)};
  color: ${({ $best, $muted }) =>
    $best ? '#1d4ed8' : $muted ? '#64748b' : '#0f172a'};
`;

const Hint = styled.p`
  margin: 10px 2px 0;
  font-size: 13px;
  line-height: 1.5;
  color: #475569;
`;

const EmptyText = styled.p`
  padding: 3rem 0;
  text-align: center;
  font-size: 1rem;
  color: #64748b;
`;

const PlaceholderText = styled.p`
  margin-bottom: 1rem;
  font-size: 0.875rem;
  color: #64748b;

  @media (max-width: 767px) {
    padding: 0 12px;
  }
`;

export default RecordsTable;
