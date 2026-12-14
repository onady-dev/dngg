// 승점: 경기 결과(승·무·패)에 따라 출전 선수에게 주는 점수.
// 경기 스코어는 다른 화면(daily 경기 요약, 선수 팀 기여도)과 같은 정의 —
// 팀 소속 선수 로그의 logitem.value 합 — 로 판정한다.

export type MatchResult = 'W' | 'D' | 'L';

export const MATCH_POINTS: Record<MatchResult, number> = { W: 3, D: 2, L: 1 };

export const matchResult = (myScore: number, oppScore: number): MatchResult =>
  myScore > oppScore ? 'W' : myScore < oppScore ? 'L' : 'D';

export const computeMatchPoints = (record: {
  wins: number;
  draws: number;
  losses: number;
}): number =>
  record.wins * MATCH_POINTS.W +
  record.draws * MATCH_POINTS.D +
  record.losses * MATCH_POINTS.L;

// (경기 x 팀) 스코어
export interface MatchTeamScore {
  gameId: number;
  team: string;
  score: number;
}

// 경기에 실제 로그를 남긴 선수와 그 소속 팀
export interface MatchParticipant {
  gameId: number;
  playerId: number;
  team: string;
}

export interface MatchRecord {
  games: number;
  wins: number;
  draws: number;
  losses: number;
  points: number;
}

const opponentOf = (team: string): string | null =>
  team === 'home' ? 'away' : team === 'away' ? 'home' : null;

// 선수별 승·무·패와 승점을 집계한다. 팀이 home/away가 아닌 참가는 판정할 수 없어 제외한다.
export function aggregateMatchRecords(
  scores: MatchTeamScore[],
  participants: MatchParticipant[],
): Map<number, MatchRecord> {
  const scoreByGameTeam = new Map<string, number>();
  scores.forEach((s) => {
    const key = `${s.gameId}:${s.team}`;
    scoreByGameTeam.set(key, (scoreByGameTeam.get(key) ?? 0) + s.score);
  });

  const records = new Map<number, MatchRecord>();
  const seen = new Set<string>();
  participants.forEach((p) => {
    const opp = opponentOf(p.team);
    if (!opp) return;
    const dedupeKey = `${p.gameId}:${p.playerId}`;
    if (seen.has(dedupeKey)) return;
    seen.add(dedupeKey);

    const result = matchResult(
      scoreByGameTeam.get(`${p.gameId}:${p.team}`) ?? 0,
      scoreByGameTeam.get(`${p.gameId}:${opp}`) ?? 0,
    );
    const record = records.get(p.playerId) ?? {
      games: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      points: 0,
    };
    record.games += 1;
    if (result === 'W') record.wins += 1;
    else if (result === 'D') record.draws += 1;
    else record.losses += 1;
    record.points += MATCH_POINTS[result];
    records.set(p.playerId, record);
  });
  return records;
}
