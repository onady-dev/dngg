export interface LogItemDef {
  id: number;
  name: string;
  value: number;
}

export interface PlayerRecord {
  id: number;
  name: string;
  backnumber: number;
  totalScore: number;
  efficiency: number;
  // 이날 완료된 출전 경기의 승점. 구버전 백엔드 응답에는 없을 수 있다.
  matchPoints?: number;
  logItem: {
    [id: number]: { id: number; name: string; value: number; count: number };
  };
}

export interface GameSummary {
  id: number;
  homeTeamName: string | null;
  awayTeamName: string | null;
  homeScore: number;
  awayScore: number;
  status: string;
}
