import {
  ContributionAxisKey,
  GameResultLetter,
  PlayerContribution,
  PlayerTeamImpact,
} from "./types";

// 가장 점수가 높은 축으로 선수의 한 줄 별명을 정한다.
const AXIS_TITLES: Record<ContributionAxisKey, string> = {
  win: "이기는 경기의 중심",
  clutch: "승부처의 해결사",
  margin: "점수 차를 벌리는 선수",
  momentum: "요즘 가장 뜨거운 선수",
  chemistry: "동료를 살리는 연결고리",
  attendance: "빠짐없는 개근왕",
};

export interface Headline {
  lead: string; // "김민준, 3연승 이끈"
  title: string; // "승부처의 해결사"
}

export function buildHeadline(
  name: string,
  contribution: PlayerContribution | null,
  impact: PlayerTeamImpact | null,
): Headline {
  const scored = (contribution?.axes ?? []).filter(
    (a) => a.score !== null,
  ) as { key: ContributionAxisKey; score: number }[];
  if (!contribution?.hasData || scored.length === 0) {
    return { lead: `${name},`, title: "시즌 리포트" };
  }
  // 동점이면 축 순서(승리 기여 → … → 출석)가 앞선 쪽
  const best = scored.reduce((a, b) => (b.score > a.score ? b : a));
  const streak = impact?.streak;
  const lead =
    streak && streak.currentType === "W" && streak.current >= 2
      ? `${name}, ${streak.current}연승 이끈`
      : `${name},`;
  return { lead, title: AXIS_TITLES[best.key] };
}

const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);

export function buildSummary(
  contribution: PlayerContribution | null,
  impact: PlayerTeamImpact | null,
): string {
  if (!impact?.hasData) {
    return "아직 완료된 경기가 없어요. 경기를 마치면 리포트가 채워집니다.";
  }
  // 무료 플랜 응답은 접전·마진·케미 등 누적 수치가 null이다.
  if (impact.locked) {
    return `최근 ${impact.windowDays ?? 30}일 동안 ${impact.finishedGames}경기를 뛰었어요. 시즌 성적표와 케미 랭킹은 프로에서 볼 수 있어요.`;
  }
  const parts: string[] = [];
  const closeMargin = contribution?.closeMargin ?? 5;
  if (impact.clutch.games > 0) {
    parts.push(
      impact.clutch.wins > 0
        ? `${closeMargin}점 차 이내 접전 ${impact.clutch.games}경기에서 ${impact.clutch.wins}승을 챙겼어요.`
        : `${closeMargin}점 차 이내 접전 ${impact.clutch.games}경기에서는 아직 승리가 없어요.`,
    );
  }
  if (impact.avgMargin > 0) {
    parts.push(`뛴 경기에서 팀은 평균 ${impact.avgMargin}점 차로 앞섰어요.`);
  } else if (impact.avgMargin < 0) {
    parts.push(
      `뛴 경기에서 팀은 평균 ${Math.abs(impact.avgMargin)}점 차로 밀렸어요.`,
    );
  }
  const mate = impact.bestTeammates[0];
  if (mate) {
    parts.push(
      `케미 1위는 ${mate.name} 선수 — 함께 ${mate.games}경기 ${mate.wins}승을 합작했습니다.`,
    );
  }
  if (parts.length === 0) {
    parts.push(
      `${impact.finishedGames}경기에서 ${recordText(impact.record)}를 기록했어요.`,
    );
  }
  return parts.join(" ");
}

export const recordText = (r: {
  wins: number;
  draws: number;
  losses: number;
}) => `${r.wins}승 ${r.draws > 0 ? `${r.draws}무 ` : ""}${r.losses}패`;

export const RESULT_TEXT: Record<GameResultLetter, string> = {
  W: "승",
  D: "무",
  L: "패",
};

export function streakText(impact: PlayerTeamImpact): string {
  const { current, currentType } = impact.streak;
  if (!currentType || current === 0) return "";
  if (currentType === "W") return `현재 ${current}연승`;
  if (currentType === "L") return `현재 ${current}연패`;
  return `현재 ${current}연속 무`;
}

export { signed };
