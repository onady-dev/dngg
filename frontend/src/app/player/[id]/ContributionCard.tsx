"use client";

import ContributionRadar from "./ContributionRadar";
import ShareButton from "./ShareButton";
import { PlayerContribution } from "./types";
import * as S from "./styles/ReportStyles";

interface Props {
  playerId: number;
  playerName: string;
  contribution: PlayerContribution | null;
}

export default function ContributionCard({ playerId, playerName, contribution }: Props) {
  // 구버전 백엔드(엔드포인트 없음)·조회 실패 시에도 공유 버튼은 남긴다.
  if (!contribution) {
    return (
      <S.Card>
        <ShareButton playerId={playerId} />
      </S.Card>
    );
  }

  // 레이더(무료)와 OVR·순위(프로)를 따로 판정한다. 무료 플랜 응답은 ovr·rank가 null이다.
  const hasRadar =
    contribution.hasData && contribution.axes.some((a) => a.score !== null);
  const ranked = contribution.ovr !== null && contribution.rank !== null;
  const locked = !!contribution.locked;

  return (
    <S.Card>
      <S.IndexHead>
        <div>
          <S.IndexLabel>팀 공헌 지수</S.IndexLabel>
          <S.IndexRank>
            {ranked
              ? `그룹 ${contribution.poolSize}명 중 ${contribution.rank}위`
              : locked && contribution.hasData
                ? `최근 ${contribution.windowDays ?? 30}일 기준 · 그룹 순위는 PRO`
                : contribution.hasData
                ? "비교할 선수가 더 필요해요"
                : "완료된 경기 기록이 없어요"}
          </S.IndexRank>
        </div>
        {ranked && (
          <S.OvrBadge>
            <small>OVR</small>
            <strong>{contribution.ovr}</strong>
          </S.OvrBadge>
        )}
      </S.IndexHead>

      {(ranked || (locked && hasRadar)) && (
        <>
          <ContributionRadar axes={contribution.axes} />
          <S.Legend>
            <span>
              <S.LegendSolid />
              {playerName}
            </span>
            <span>
              <S.LegendDashed />
              그룹 평균
            </span>
          </S.Legend>
        </>
      )}

      <ShareButton playerId={playerId} />
    </S.Card>
  );
}
