import { LogItemDef, PlayerRecord } from './types';

export interface StatDef {
  key: string;
  label: string;
  short: string; // 좁은 모바일 표 머리글용
  higherIsBetter: boolean;
  isLeaderCategory: boolean; // 부문별 톱3에 노출할지
  get: (record: PlayerRecord) => number;
  format: (value: number) => string;
}

// 기본 정렬·순위 기준: 승점 → 공헌도(EFF) → 득점, 모두 내림차순
export const compareByRank = (a: PlayerRecord, b: PlayerRecord) =>
  (b.matchPoints ?? 0) - (a.matchPoints ?? 0) ||
  b.efficiency - a.efficiency ||
  b.totalScore - a.totalScore;

// 순위는 화면의 정렬 상태와 무관하게 고정한다.
// 세 값이 모두 같으면 공동 순위(1-2-2-4).
export const buildRankMap = (records: PlayerRecord[]) => {
  const map = new Map<number, number>();
  let prev: PlayerRecord | null = null;
  let prevRank = 0;
  [...records].sort(compareByRank).forEach((record, i) => {
    const rank = prev && compareByRank(prev, record) === 0 ? prevRank : i + 1;
    map.set(record.id, rank);
    prev = record;
    prevRank = rank;
  });
  return map;
};

const isFreeThrow = (name: string) => name.trim().startsWith('자유투');
const isNegative = (item: LogItemDef) =>
  ['파울', '턴오버'].includes(item.name.trim()) || item.value < 0;
// 득점 항목을 표 앞쪽에 모은다: 2점 → 3점 → 나머지(등록 순서)
const scoringOrder = (name: string) =>
  ({ '2점': 0, '3점': 1 })[name.trim()] ?? 2;

export const buildStats = (logItems: LogItemDef[]): StatDef[] => {
  const plain = (
    key: string,
    label: string,
    get: StatDef['get'],
  ): StatDef => ({
    key,
    label,
    short: label,
    higherIsBetter: true,
    isLeaderCategory: true,
    get,
    format: String,
  });

  const stats: StatDef[] = [
    plain('matchPoints', '승점', (r) => r.matchPoints ?? 0),
    {
      ...plain('efficiency', '공헌도(EFF)', (r) => r.efficiency),
      short: 'EFF',
      format: (value) => value.toFixed(1),
    },
    plain('total', '득점', (r) => r.totalScore),
  ];

  const toStat = (item: LogItemDef): StatDef => ({
    ...plain(
      `item-${item.id}`,
      item.name,
      (r) => r.logItem[item.id]?.count ?? 0,
    ),
    short: item.name.trim() === '턴오버' ? '턴오' : item.name,
    higherIsBetter: !isNegative(item),
    isLeaderCategory: !isNegative(item),
  });

  const fieldItems = logItems
    .filter((item) => !isFreeThrow(item.name))
    .sort((a, b) => scoringOrder(a.name) - scoringOrder(b.name));
  const isFieldGoal = (item: LogItemDef) => scoringOrder(item.name) < 2;
  stats.push(...fieldItems.filter(isFieldGoal).map(toStat));

  // 자유투 1점/2점은 횟수가 아니라 득점 합계 한 칸으로 합친다.
  const freeThrows = logItems.filter((item) => isFreeThrow(item.name));
  if (freeThrows.length > 0) {
    stats.push({
      ...plain('freeThrow', '자유투 득점', (r) =>
        freeThrows.reduce(
          (sum, item) => sum + (r.logItem[item.id]?.value ?? 0),
          0,
        ),
      ),
      short: 'FT',
      isLeaderCategory: false,
    });
  }

  stats.push(...fieldItems.filter((item) => !isFieldGoal(item)).map(toStat));
  return stats;
};
