import {
  ContributionAxis,
  ContributionAxisKey,
  GroupParticipantRow,
  PlayerContribution,
} from './contribution.types';
import { TeamAggRow } from './team-impact.types';
import { percentileRank } from './ability.util';
import { CLOSE_MARGIN, MIN_CHEMISTRY_GAMES, round1 } from './team-impact.util';
import {
  MATCH_POINTS,
  MatchResult,
  matchResult,
} from 'src/common/match-points';

// "기세"는 최근 이 경기 수의 경기당 승점으로 본다.
export const MOMENTUM_GAMES = 5;

// 백분위(0~100)를 40~99 점수로 환산한다. 0점·100점 같은 극단 표시를 피하고
// 게임 카드처럼 읽히게 하려는 표시용 변환이다.
export const toDisplayScore = (percentile: number): number =>
  40 + Math.round(percentile * 0.59);

export const AXIS_LABELS: Record<ContributionAxisKey, string> = {
  win: '승리 기여',
  clutch: '승부처',
  margin: '득실 마진',
  momentum: '기세',
  chemistry: '케미',
  attendance: '출석',
};
const AXIS_ORDER: ContributionAxisKey[] = [
  'win',
  'clutch',
  'margin',
  'momentum',
  'chemistry',
  'attendance',
];

interface PlayedGame {
  gameId: number;
  team: string;
  date: string;
  margin: number;
  result: MatchResult;
}

// 승 1 · 무 0.5 · 패 0
const winValue = (r: MatchResult) => (r === 'W' ? 1 : r === 'D' ? 0.5 : 0);
const mean = (xs: number[]) =>
  xs.length ? xs.reduce((s, v) => s + v, 0) / xs.length : 0;
const opponentOf = (team: string): string | null =>
  team === 'home' ? 'away' : team === 'away' ? 'home' : null;

// 선수별 출전 경기를 날짜 오름차순(동일 날짜는 gameId 오름차순)으로 만든다.
export function buildPlayedGames(
  participants: GroupParticipantRow[],
  teamAgg: TeamAggRow[],
): Map<number, PlayedGame[]> {
  const score = new Map<string, number>();
  teamAgg.forEach((r) => {
    const key = `${r.gameId}:${r.team}`;
    score.set(key, (score.get(key) ?? 0) + r.valueSum);
  });

  const byPlayer = new Map<number, PlayedGame[]>();
  const seen = new Set<string>();
  participants.forEach((p) => {
    const opp = opponentOf(p.team);
    if (!opp) return;
    const key = `${p.gameId}:${p.playerId}`;
    if (seen.has(key)) return;
    seen.add(key);
    const mine = score.get(`${p.gameId}:${p.team}`) ?? 0;
    const theirs = score.get(`${p.gameId}:${opp}`) ?? 0;
    const list = byPlayer.get(p.playerId) ?? [];
    list.push({
      gameId: p.gameId,
      team: p.team,
      date: p.date,
      margin: mine - theirs,
      result: matchResult(mine, theirs),
    });
    byPlayer.set(p.playerId, list);
  });

  byPlayer.forEach((list) =>
    list.sort((a, b) => {
      const ta = new Date(a.date).getTime();
      const tb = new Date(b.date).getTime();
      return ta !== tb ? ta - tb : a.gameId - b.gameId;
    }),
  );
  return byPlayer;
}

// 케미: 3경기 이상 같은 팀으로 뛴 동료마다
// (이 선수와 함께일 때 동료의 승률 − 동료의 전체 승률)을 구해 평균낸다(%p).
// "이 선수가 같이 뛰면 동료가 평소보다 더 이긴다"를 뜻한다.
export function computeChemistryLift(
  playerId: number,
  played: Map<number, PlayedGame[]>,
): number | null {
  const mine = played.get(playerId) ?? [];
  if (mine.length === 0) return null;
  const myTeamByGame = new Map<number, string>();
  mine.forEach((g) => myTeamByGame.set(g.gameId, g.team));

  const lifts: number[] = [];
  played.forEach((games, mateId) => {
    if (mateId === playerId || games.length === 0) return;
    const together = games.filter((g) => myTeamByGame.get(g.gameId) === g.team);
    if (together.length < MIN_CHEMISTRY_GAMES) return;
    const withRate = mean(together.map((g) => winValue(g.result)));
    const overall = mean(games.map((g) => winValue(g.result)));
    lifts.push((withRate - overall) * 100);
  });
  return lifts.length ? round1(mean(lifts)) : null;
}

function rawAxes(
  playerId: number,
  played: Map<number, PlayedGame[]>,
  totalGames: number,
): Record<ContributionAxisKey, number | null> {
  const games = played.get(playerId) ?? [];
  if (games.length === 0) {
    return {
      win: null,
      clutch: null,
      margin: null,
      momentum: null,
      chemistry: null,
      attendance: null,
    };
  }
  const close = games.filter((g) => Math.abs(g.margin) <= CLOSE_MARGIN);
  const points = (gs: PlayedGame[]) =>
    mean(gs.map((g) => MATCH_POINTS[g.result]));
  return {
    win: round2(points(games)),
    clutch: close.length
      ? round2(mean(close.map((g) => winValue(g.result))))
      : null,
    margin: round1(mean(games.map((g) => g.margin))),
    momentum: round2(points(games.slice(-MOMENTUM_GAMES))),
    chemistry: computeChemistryLift(playerId, played),
    attendance: totalGames > 0 ? round2(games.length / totalGames) : null,
  };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function computeContribution(input: {
  participants: GroupParticipantRow[];
  teamAgg: TeamAggRow[];
  targetPlayerId: number;
  groupId: number;
}): PlayerContribution {
  const { participants, teamAgg, targetPlayerId, groupId } = input;
  const played = buildPlayedGames(participants, teamAgg);
  const totalGames = new Set(participants.map((p) => p.gameId)).size;

  const poolIds = [...played.keys()].filter(
    (pid) => (played.get(pid) ?? []).length > 0,
  );
  const poolSize = poolIds.length;
  const targetPlayed = (played.get(targetPlayerId) ?? []).length;
  const hasData = targetPlayed > 0;

  const raws = new Map<number, Record<ContributionAxisKey, number | null>>();
  poolIds.forEach((pid) => raws.set(pid, rawAxes(pid, played, totalGames)));

  // 축별로 모든 선수의 환산 점수를 구한다(그룹 평균·OVR 순위에 필요).
  const scores = new Map<
    number,
    Partial<Record<ContributionAxisKey, number>>
  >();
  poolIds.forEach((pid) => scores.set(pid, {}));
  const groupAvg: Partial<Record<ContributionAxisKey, number>> = {};

  if (poolSize > 1) {
    AXIS_ORDER.forEach((key) => {
      const valued = poolIds.filter((pid) => raws.get(pid)?.[key] != null);
      if (valued.length < 2) return;
      const distribution = valued.map((pid) => raws.get(pid)![key] as number);
      const axisScores = valued.map((pid) => {
        const s = toDisplayScore(
          percentileRank(distribution, raws.get(pid)![key] as number, true),
        );
        scores.get(pid)![key] = s;
        return s;
      });
      groupAvg[key] = Math.round(mean(axisScores));
    });
  }

  const ovrOf = (pid: number): number | null => {
    const vals = Object.values(scores.get(pid) ?? {});
    return vals.length ? Math.round(mean(vals)) : null;
  };
  const ovr = hasData ? ovrOf(targetPlayerId) : null;
  let rank: number | null = null;
  if (ovr !== null) {
    const ovrs = poolIds.map(ovrOf).filter((v): v is number => v !== null);
    rank = 1 + ovrs.filter((v) => v > ovr).length;
  }

  const targetRaw = raws.get(targetPlayerId);
  const targetScores = scores.get(targetPlayerId) ?? {};
  const axes: ContributionAxis[] = AXIS_ORDER.map((key) => ({
    key,
    label: AXIS_LABELS[key],
    score: hasData ? (targetScores[key] ?? null) : null,
    groupAvgScore: groupAvg[key] ?? null,
    raw: targetRaw?.[key] ?? null,
  }));

  return {
    playerId: targetPlayerId,
    groupId,
    hasData,
    poolSize,
    ovr,
    rank,
    attendance: { played: targetPlayed, total: totalGames },
    closeMargin: CLOSE_MARGIN,
    axes,
  };
}
