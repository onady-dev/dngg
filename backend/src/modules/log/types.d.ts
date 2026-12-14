export type DailyLog = {
  player: Player[];
};

export type Player = {
  id: number;
  name: string;
  backnumber: number;
  totalScore: number;
  efficiency: number;
  // 이 날짜에 완료된 출전 경기의 승점 (승 3 · 무 2 · 패 1)
  matchPoints: number;
  logItem: LogItem;
};

export type LogItem = {
  [id: number]: {
    id: number;
    name: string;
    value: number;
    count: number;
  };
};

export type GameSummary = {
  id: number;
  homeTeamName: string | null;
  awayTeamName: string | null;
  homeScore: number;
  awayScore: number;
  status: string;
};
