// 게임 기록 인터페이스
export interface GameRecord {
  gameId: number;
  gameName: string;
  gameDate: string;
  homeTeamName: string;
  awayTeamName: string;
  logs: {
    name: string;
    count: number;
    value: number;
  }[];
  totalScore: number;
  efficiency: number;
}

export interface Player {
  id: number;
  name: string;
  position: string;
  backnumber: string;
}

// 그룹 선수 목록(선수 전환 콤보박스용). backnumber/position은 표시에만 사용.
export interface GroupPlayer {
  id: number;
  name: string;
  backnumber?: string | number | null;
  position?: string | null;
}

export interface AbilityAxis {
  key: string;
  label: string;
  score: number | null;
  rawPerGame: number;
  groupAvgPerGame: number;
  higherIsBetter: boolean;
}

export interface PlayerAbility {
  playerId: number;
  groupId: number;
  mode: "basketball" | "dynamic";
  gamesPlayed: number;
  groupSize: number;
  hasData: boolean;
  axes: AbilityAxis[];
}

export type GameResultLetter = "W" | "D" | "L";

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
  // 농구: scoring|assist|rebound|defense, 커스텀 그룹: `item:<기록 항목 이름>`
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
  // 승점(승 3 · 무 2 · 패 1). 구버전 백엔드 응답에는 없을 수 있다.
  matchPoints?: number;
  matchPointsPerGame?: number;
  winRate: number | null;
  recentForm: GameResultLetter[];
  streak: {
    current: number;
    currentType: GameResultLetter | null;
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
  // 완료 경기별 결과(최신순). 구버전 백엔드 응답에는 없을 수 있다.
  games?: GameSummary[];
}

export interface GameSummary {
  gameId: number;
  date: string;
  // 선수의 소속 팀. 구버전 백엔드 응답에는 없을 수 있다.
  team?: "home" | "away";
  result: GameResultLetter;
  myScore: number;
  oppScore: number;
  myPoints: number;
}

export type ContributionAxisKey =
  | "win"
  | "clutch"
  | "margin"
  | "momentum"
  | "chemistry"
  | "attendance";

export interface ContributionAxis {
  key: ContributionAxisKey;
  label: string;
  score: number | null; // 40~99 환산 점수
  groupAvgScore: number | null;
  raw: number | null;
}

// GET /player/:id/contribution — 팀 공헌 지수(승패·출석 기반, 종목 무관)
export interface PlayerContribution {
  playerId: number;
  groupId: number;
  hasData: boolean;
  poolSize: number;
  ovr: number | null;
  rank: number | null;
  attendance: { played: number; total: number };
  closeMargin: number;
  axes: ContributionAxis[];
}
