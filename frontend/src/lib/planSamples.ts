// 프로 잠금(ProLock) 블러 미리보기용 고정 샘플.
// 무료 플랜 응답에는 누적 수치가 없으므로 실제 데이터가 아니라 이 값으로 그린다.
// 실존 인물·팀 이름을 쓰지 않는다.
import type {
  PlayerContribution,
  PlayerTeamImpact,
  TeammateChemistry,
} from "@/app/player/[id]/types";
import type { RankingCategory } from "@/app/rankings/components/RankingLeaders";

export const SAMPLE_TEAMMATES: TeammateChemistry[] = [
  { playerId: -1, name: "선수 A", games: 8, wins: 6, draws: 0, losses: 2, winRate: 75 },
  { playerId: -2, name: "선수 B", games: 7, wins: 5, draws: 0, losses: 2, winRate: 71 },
  { playerId: -3, name: "선수 C", games: 6, wins: 4, draws: 0, losses: 2, winRate: 67 },
];

export const SAMPLE_TEAM_IMPACT: PlayerTeamImpact = {
  playerId: -1,
  groupId: -1,
  finishedGames: 12,
  hasData: true,
  record: { wins: 8, draws: 1, losses: 3 },
  matchPoints: 29,
  matchPointsPerGame: 2.4,
  winRate: 67,
  recentForm: ["W", "W", "L", "W", "D"],
  streak: { current: 2, currentType: "W", best: 4 },
  avgTeamScore: 58,
  avgOpponentScore: 51,
  avgMargin: 7,
  clutch: { games: 4, wins: 3, draws: 0, losses: 1, winRate: 75 },
  contributions: [],
  ability: { effPerGame: 14.2, astToRatio: 1.8, astCount: 22, toCount: 12 },
  impact: { avgPointsInWins: 15, avgPointsInLosses: 9 },
  bestTeammates: SAMPLE_TEAMMATES,
  games: [],
};

export const SAMPLE_CONTRIBUTION: PlayerContribution = {
  playerId: -1,
  groupId: -1,
  hasData: true,
  poolSize: 14,
  ovr: 82,
  rank: 3,
  attendance: { played: 12, total: 14 },
  closeMargin: 5,
  axes: [],
};

const samplePlayer = (i: number, total: number) => ({
  playerId: String(-i),
  playerName: `선수 ${String.fromCharCode(64 + i)}`,
  number: String(i * 7),
  value: total,
  totalCount: total,
  avgPerGame: Math.round((total / 10) * 10) / 10,
  gamesPlayed: 10,
});

export const SAMPLE_RANKING: RankingCategory = {
  id: -999,
  name: "샘플",
  value: 1,
  players: [52, 47, 41, 36, 30, 24, 19, 12].map((v, i) => samplePlayer(i + 1, v)),
};
