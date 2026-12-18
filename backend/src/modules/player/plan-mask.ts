import { PlayerContribution } from './contribution.types';
import { PlayerTeamImpact } from './team-impact.types';

// 무료 플랜 선수 리포트 마스킹.
// 규칙: 그림·카드(레이더, 팀 내 비중 공유 카드, 최근 경기)에 쓰이는 필드는 남기고,
// 누적 수치·순위(시즌 성적표, OVR·순위, 케미)는 null/빈 배열로 비운다.
// 필드를 삭제하지 않고 null로 두는 이유: 응답 계약을 유지해 구버전 프론트와의 배포 스큐를 막는다.

export const CONTRIBUTION_LOCKED_FIELDS = [
  'ovr',
  'rank',
  'attendance',
] as const;

export type LockedContribution = Omit<
  PlayerContribution,
  (typeof CONTRIBUTION_LOCKED_FIELDS)[number]
> & {
  ovr: null;
  rank: null;
  attendance: null;
  locked: true;
  // 무료 플랜이 집계한 최근 기간(일)
  windowDays: number;
};

export function maskContribution(
  c: PlayerContribution,
  windowDays: number,
): LockedContribution {
  return {
    ...c,
    ovr: null,
    rank: null,
    attendance: null,
    // 레이더는 환산 점수(score·groupAvgScore)만 그린다. 원값은 누적 수치라 숨긴다.
    axes: c.axes.map((axis) => ({ ...axis, raw: null })),
    locked: true,
    windowDays,
  };
}

export const TEAM_IMPACT_LOCKED_FIELDS = [
  'record',
  'matchPoints',
  'matchPointsPerGame',
  'winRate',
  'recentForm',
  'streak',
  'avgTeamScore',
  'avgOpponentScore',
  'avgMargin',
  'clutch',
  'ability',
  'impact',
] as const;

type TeamImpactLockedField = (typeof TEAM_IMPACT_LOCKED_FIELDS)[number];

export type LockedTeamImpact = Omit<
  PlayerTeamImpact,
  TeamImpactLockedField | 'bestTeammates'
> & { [K in TeamImpactLockedField]: null } & {
  // 프론트가 배열로 다루므로 null 대신 빈 배열
  bestTeammates: [];
  locked: true;
  windowDays: number;
};

export function maskTeamImpact(
  t: PlayerTeamImpact,
  windowDays: number,
): LockedTeamImpact {
  const masked = { ...t } as Record<string, unknown>;
  for (const field of TEAM_IMPACT_LOCKED_FIELDS) masked[field] = null;
  masked.bestTeammates = [];
  masked.locked = true;
  masked.windowDays = windowDays;
  // 남는 것: playerId, groupId, finishedGames, hasData,
  // contributions(팀 내 비중 공유 카드), games(최근 경기)
  return masked as unknown as LockedTeamImpact;
}
