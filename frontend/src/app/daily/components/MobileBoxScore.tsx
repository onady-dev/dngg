"use client";

import { useMemo, useState } from 'react';
import Link from 'next/link';
import styled from 'styled-components';
import { PlayerRecord } from '../types';
import { buildRankMap, compareByRank, StatDef } from '../stats';

interface Props {
  records: PlayerRecord[];
  stats: StatDef[];
}

// 기본 기록 항목(12칸)까지는 한 화면에 맞추고, 항목을 추가한 그룹만 가로 스크롤한다.
const MAX_FIT_COLUMNS = 12;
const NAME_WIDTH = 76;
const EFF_WIDTH = 37;
const SCROLL_COLUMN_WIDTH = 44;

const MobileBoxScore = ({ records, stats }: Props) => {
  const [sort, setSort] = useState<{ key: string; desc: boolean } | null>(null);
  const scrolls = stats.length > MAX_FIT_COLUMNS;

  const rankById = useMemo(() => buildRankMap(records), [records]);
  const bestByKey = useMemo(
    () =>
      new Map(
        stats.map((stat) => [stat.key, Math.max(...records.map(stat.get))]),
      ),
    [records, stats],
  );

  const sorted = useMemo(() => {
    const base = [...records].sort(compareByRank);
    const stat = sort && stats.find((s) => s.key === sort.key);
    if (!stat) return base;
    return base.sort(
      (a, b) => (stat.get(b) - stat.get(a)) * (sort.desc ? 1 : -1),
    );
  }, [records, stats, sort]);

  // 내림차순 → 오름차순 → 기본 순위
  const toggleSort = (key: string) =>
    setSort((prev) => {
      if (prev?.key !== key) return { key, desc: true };
      return prev.desc ? { key, desc: false } : null;
    });

  return (
    <section aria-label="선수별 전체 기록">
      <Scroller $scrolls={scrolls}>
        <Table
          style={
            scrolls
              ? {
                  width:
                    NAME_WIDTH + EFF_WIDTH + (stats.length - 1) * SCROLL_COLUMN_WIDTH,
                }
              : undefined
          }
        >
          <thead>
            <tr>
              <NameHead scope="col">선수</NameHead>
              {stats.map((stat) => {
                const active = sort?.key === stat.key;
                return (
                  <StatHead
                    key={stat.key}
                    scope="col"
                    style={
                      stat.key === 'efficiency' ? { width: EFF_WIDTH } : undefined
                    }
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
                      <span>{stat.short}</span>
                      {active && (
                        <SortMark aria-hidden="true">
                          {sort.desc ? '▼' : '▲'}
                        </SortMark>
                      )}
                    </SortButton>
                  </StatHead>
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
                    // 승점은 같은 팀이 모두 1위가 되기 쉬워 강조에서 뺀다.
                    const best =
                      stat.higherIsBetter &&
                      stat.key !== 'matchPoints' &&
                      value > 0 &&
                      value === bestByKey.get(stat.key);
                    return (
                      <StatCell
                        key={stat.key}
                        $best={best}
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
        항목 이름을 누르면 정렬됩니다.
      </Hint>
    </section>
  );
};

// 가로 스크롤 컨테이너 안에서는 sticky 기준이 컨테이너가 되므로 머리글 오프셋을 0으로 둔다.
const Scroller = styled.div<{ $scrolls: boolean }>`
  --head-top: ${({ $scrolls }) => ($scrolls ? '0px' : 'var(--header-height)')};
  overflow-x: ${({ $scrolls }) => ($scrolls ? 'auto' : 'visible')};

  @media (max-width: 351px) {
    --head-top: 0px;
    overflow-x: auto;
  }
`;

const Table = styled.table`
  width: 100%;
  min-width: 352px;
  table-layout: fixed;
  border-collapse: separate;
  border-spacing: 0;
  font-variant-numeric: tabular-nums;

  th,
  td {
    padding: 0;
    border-bottom: 1px solid #e2e8f0;
    background: white;
  }

  thead th {
    position: sticky;
    top: var(--head-top);
    z-index: 2;
    background: #f1f5f9;
  }
`;

const NameHead = styled.th`
  && {
    left: 0;
    z-index: 3;
    width: ${NAME_WIDTH}px;
    padding-left: 8px;
    text-align: left;
    font-size: 11px;
    font-weight: 600;
    color: #475569;
  }
`;

const StatHead = styled.th`
  text-align: center;
`;

const SortButton = styled.button<{ $active: boolean }>`
  position: relative;
  display: block;
  width: 100%;
  height: 36px;
  overflow: hidden;
  text-overflow: ellipsis;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: -0.3px;
  white-space: nowrap;
  color: ${({ $active }) => ($active ? '#1d4ed8' : '#475569')};

  &:focus-visible {
    outline: 2px solid #2563eb;
    outline-offset: -2px;
  }
`;

const SortMark = styled.span`
  position: absolute;
  bottom: 1px;
  left: 0;
  right: 0;
  font-size: 7px;
  line-height: 1;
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
  gap: 4px;
  height: 43px;
  padding-left: 6px;
  color: #0f172a;

  &:focus-visible {
    outline: 2px solid #2563eb;
    outline-offset: -2px;
  }
`;

const Rank = styled.span<{ $top: boolean }>`
  flex: none;
  width: 15px;
  font-size: 11px;
  font-weight: 600;
  text-align: center;
  color: ${({ $top }) => ($top ? '#1d4ed8' : '#64748b')};
`;

const Name = styled.span`
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13px;
  font-weight: 600;
`;

const StatCell = styled.td<{ $best: boolean; $muted: boolean; $strong: boolean }>`
  text-align: center;
  font-size: 13px;
  font-weight: ${({ $best, $strong }) => ($best || $strong ? 700 : 400)};
  color: ${({ $best, $muted }) =>
    $best ? '#1d4ed8' : $muted ? '#64748b' : '#0f172a'};
`;

const Hint = styled.p`
  padding: 10px 10px 16px;
  font-size: 12px;
  line-height: 1.5;
  color: #475569;
`;

export default MobileBoxScore;
