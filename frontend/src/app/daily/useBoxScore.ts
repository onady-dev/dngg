import { useMemo, useState } from 'react';
import { PlayerRecord } from './types';
import { buildRankMap, compareByRank, StatDef } from './stats';

export interface BoxScoreSort {
  key: string;
  desc: boolean;
}

// 모바일·데스크톱 기록 표가 공유하는 정렬·순위·부문 1위 계산
export const useBoxScore = (records: PlayerRecord[], stats: StatDef[]) => {
  const [sort, setSort] = useState<BoxScoreSort | null>(null);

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

  // 승점은 같은 팀이 모두 1위가 되기 쉬워 강조에서 뺀다.
  const isBest = (stat: StatDef, value: number) =>
    stat.higherIsBetter &&
    stat.key !== 'matchPoints' &&
    value > 0 &&
    value === bestByKey.get(stat.key);

  return { sort, sorted, rankById, toggleSort, isBest };
};
