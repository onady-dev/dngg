// 리포지토리 → util 입력: 그룹 완료 경기에 실제 로그를 남긴 (경기 x 선수) 참가 행
export interface GroupParticipantRow {
  gameId: number;
  playerId: number;
  team: string;
  date: string;
}

export type ContributionAxisKey =
  | 'win'
  | 'clutch'
  | 'margin'
  | 'momentum'
  | 'chemistry'
  | 'attendance';

export interface ContributionAxis {
  key: ContributionAxisKey;
  label: string;
  // 40~99 환산 점수(그룹 내 백분위 기반). 비교 대상이 없거나 값이 없으면 null
  score: number | null;
  // 같은 축의 그룹 평균 환산 점수(레이더의 점선)
  groupAvgScore: number | null;
  // 원값: win·momentum=경기당 승점, clutch·attendance=비율(0~1),
  // margin=경기당 득실 마진, chemistry=동료 승률 상승폭(%p)
  raw: number | null;
}

export interface PlayerContribution {
  playerId: number;
  groupId: number;
  hasData: boolean;
  // 순위 모집단: 완료 경기 1경기 이상 뛴 선수 수
  poolSize: number;
  ovr: number | null;
  rank: number | null;
  attendance: { played: number; total: number };
  closeMargin: number;
  axes: ContributionAxis[];
}
