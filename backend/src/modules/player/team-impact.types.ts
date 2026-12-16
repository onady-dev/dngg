// 리포지토리 → util 입력 로우 타입
export interface GameRow {
  gameId: number;
  team: 'home' | 'away';
  date: string;
}
export interface TeamAggRow {
  gameId: number;
  team: string;
  name: string;
  count: number;
  valueSum: number;
}
export interface SelfAggRow {
  gameId: number;
  name: string;
  count: number;
  valueSum: number;
}
export interface RosterRow {
  gameId: number;
  team: string;
  playerId: number;
  name: string;
}

// API 응답 타입
export interface TeammateChemistry {
  playerId: number;
  name: string;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  winRate: number;
}
export interface ContributionShare {
  // 농구 항목: scoring|assist|rebound|defense. 농구 항목이 없는 커스텀 그룹은
  // 기록 항목 이름 그대로 `item:<이름>`.
  key: string;
  label: string;
  share: number | null;
  present: boolean;
}
export interface PlayerTeamImpact {
  playerId: number;
  groupId: number;
  finishedGames: number;
  hasData: boolean;
  record: { wins: number; draws: number; losses: number };
  // 승 3 · 무 2 · 패 1
  matchPoints: number;
  matchPointsPerGame: number;
  winRate: number | null;
  recentForm: ('W' | 'D' | 'L')[];
  streak: {
    current: number;
    currentType: 'W' | 'D' | 'L' | null;
    best: number;
  };
  avgTeamScore: number;
  avgOpponentScore: number;
  avgMargin: number;
  clutch: {
    games: number;
    wins: number;
    draws: number;
    losses: number;
    winRate: number | null;
  };
  contributions: ContributionShare[];
  ability: {
    effPerGame: number;
    astToRatio: number | null;
    astCount: number;
    toCount: number;
  };
  impact: { avgPointsInWins: number | null; avgPointsInLosses: number | null };
  bestTeammates: TeammateChemistry[];
  // 완료 경기별 결과(최신순)
  games: GameSummary[];
}
export interface GameSummary {
  gameId: number;
  date: string;
  // 대상 선수의 소속 팀(home|away). myScore가 이 팀의 점수다.
  team: 'home' | 'away';
  result: 'W' | 'D' | 'L';
  myScore: number;
  oppScore: number;
  myPoints: number;
}
