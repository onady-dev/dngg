"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import styled from "styled-components";
import { Game, LogItem, Log } from "@/types/game";
import { api } from "@/lib/axios";
import { useAuthStore } from "@/app/stores/useAuthStore";
import { useToast } from "@/app/components/ui/Toast";
import { track } from "@/lib/analytics";

const COACHMARK_STORAGE_KEY = "record_coachmark_seen";

// 뒤로가기로 기록 화면을 나간 경기 표시. 다시 들어오면 쿼터 휴식 후 복귀로 보고
// 다음 쿼터로 넘긴다. 탭 단위로만 기억하도록 sessionStorage를 쓴다.
const leftByBackKey = (gameId: string | number) => `record_left_by_back:${gameId}`;
// 자동 전환은 정규 쿼터(1~3Q → 다음 쿼터)까지만 한다. 4Q 이후 재진입은
// 경기 종료 확인인 경우가 많아 연장으로 자동 진입시키지 않는다.
const AUTO_ADVANCE_LAST_QUARTER = 4;

// 기록 중에 선수 버튼 위치가 바뀌면 오입력으로 이어진다. 서버에서 경기를 다시 받아와도
// 화면에 이미 놓인 선수는 그 자리를 지키고, 새로 추가된 선수만 뒤에 붙인다.
const keepPlayerOrder = <P extends { id: number }>(prev: P[], next: P[]): P[] => {
  const position = new Map(prev.map((player, index) => [player.id, index]));
  return next
    .map((player, index) => ({ player, index }))
    .sort((a, b) => {
      const pa = position.get(a.player.id) ?? prev.length + a.index;
      const pb = position.get(b.player.id) ?? prev.length + b.index;
      return pa - pb;
    })
    .map(({ player }) => player);
};

const mergeServerGame = (prev: Game | null, next: Game): Game =>
  prev && prev.id === next.id
    ? {
        ...next,
        homePlayers: keepPlayerOrder(prev.homePlayers, next.homePlayers),
        awayPlayers: keepPlayerOrder(prev.awayPlayers, next.awayPlayers),
      }
    : next;

// 쿼터 번호 표시: 1~4는 nQ, 5부터는 연장1, 연장2…
const formatQuarter = (q: number | null | undefined) => {
  const quarter = q ?? 1;
  return quarter <= 4 ? `${quarter}Q` : `연장${quarter - 4}`;
};

// 가로 모드 고정 패널은 폭이 190px뿐이라 '연장1'이 자리를 많이 먹는다.
// 칩에서만 쓰는 축약형 — 로그 항목은 읽기 쉬운 formatQuarter를 그대로 쓴다.
const formatQuarterShort = (q: number) => (q <= 4 ? `${q}Q` : `OT${q - 4}`);

// 현재 쿼터 기준 앞뒤로 이만큼만 펼쳐 보여준다 (나머지는 접는다).
const QUARTER_WINDOW = 1;

// 좁은 가로 화면(고정 패널이 뜨는 조건)인지. CSS 미디어쿼리로는 글자를 바꿀 수
// 없어서 같은 조건을 JS로도 본다.
const useCompactLandscape = () => {
  const [matches, setMatches] = useState(false);
  useEffect(() => {
    const query = window.matchMedia(
      "(orientation: landscape) and (max-height: 500px)",
    );
    const update = () => setMatches(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return matches;
};

const Container = styled.div`
  /* 가로 모드 고정 패널의 폭. 그리드 가운데 열도 같은 값을 써서 폭을 맞춘다. */
  --record-center-w: 190px;
  /* 헤더 실측 높이 — ResizeObserver가 런타임에 덮어쓴다(쿼터 칩 줄바꿈으로 변한다).
     기록 패널을 헤더 바로 아래에 붙이는 데 쓰인다. */
  --record-header-h: 144px;
  /* 화면 위/아래 여백 — 위는 패널 시작점, 아래는 화면 끝까지 내리기 위한 최소 여백.
     하단 PWA 설치 배너(InstallPrompt)는 자리를 비워두지 않는다: 7일간 닫힘이
     기억되고 standalone 모드에서는 아예 뜨지 않아 없는 경우가 흔한데, 항상 74px를
     비워두면 그만큼 로그가 늘 짧아진다. 로그는 최신순이라 배너가 겹치는 아래쪽은
     오래된 항목이고, 피드가 스크롤되므로 가려도 볼 수 있다. */
  --record-gap-top: 0.5rem;
  /* 배너가 떠 있을 때만 그 높이만큼 물러난다 (InstallPrompt가 --install-banner-h를
     publish한다). 배너가 없으면 0이라 화면 끝까지 내려간다. */
  --record-gap-bottom: calc(0.5rem + var(--install-banner-h, 0px));

  padding: 0.5rem;
  position: relative;
  min-height: 100vh;
  height: 100%;
  background-color: var(--background-color);
  display: flex;
  flex-direction: column;
  overflow: auto;

  @media (min-width: 768px) {
    padding: 1rem;
  }

  /* 이 컨테이너가 스크롤 주체다 — 아래 useEffect가 주입하는 .full-height 규칙이
     height: calc(100vh - 2rem)를 !important로 걸고 여기 overflow: auto가 붙어 있다.
     그래서 안쪽 sticky는 문서가 아니라 이 스크롤포트를 기준으로 동작한다. */
  @media (orientation: landscape) and (max-height: 500px) {
    height: auto;
    min-height: calc(100vh + 60px);
    /* 하단에 PWA 설치 배너(InstallPrompt)가 position: fixed로 깔린다 */
    padding-bottom: 70px;
  }
`;

const BackButton = styled.button`
  position: fixed;
  top: 1rem;
  left: 1rem;
  /* 아이콘만 남았으므로 터치 타겟이 44px 아래로 내려가지 않도록 크기를 고정한다 */
  width: 2.25rem;
  height: 2.25rem;
  display: flex;
  align-items: center;
  justify-content: center;
  background-color: #f3f4f6;
  border-radius: 0.375rem;
  font-size: 1.125rem;
  line-height: 1;
  color: #374151;
  transition: background-color 0.2s;
  z-index: 1000;

  &:hover {
    background-color: #e5e7eb;
  }

  @media (min-width: 768px) {
    top: 1.5rem;
    left: 1.5rem;
  }
`;

const GameInfoHeader = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  margin-bottom: 0.5rem;
  /* 뒤로가기 버튼이 좌상단에 고정되어 있어, 가운데 정렬된 경기명이 그 아래로
     밀려들어가지 않도록 양쪽에 같은 폭을 비워 둔다 */
  padding: 0 2.75rem;

  /* 모바일 가로: 뒤로가기 버튼과 같은 position: fixed로 화면에 붙여, 스크롤과
     무관하게 항상 보이게 한다. sticky는 스크롤 주체(주소창 높이에 따라 문서가
     되기도 하고 .full-height 컨테이너가 되기도 한다)를 잘못 잡으면 그냥 안 붙는다.
     폭은 가운데 로그 열과 같은 --record-center-w로 맞추고 세로로 쌓는다. */
  @media (orientation: landscape) and (max-height: 500px) {
    position: fixed;
    top: var(--record-gap-top);
    left: 50%;
    transform: translateX(-50%);
    width: var(--record-center-w);
    z-index: 30;
    margin-bottom: 0;
    padding: 0.5rem;
    gap: 0.375rem;
    background: white;
    border-radius: 0.5rem 0.5rem 0 0;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
  }
`;

const GameName = styled.h2`
  font-size: 1.25rem;
  font-weight: 600;
  margin-bottom: 0.5rem;
  text-align: center;

  /* 가로 모드에서는 헤더를 한 줄로 압축해야 해서 경기명을 숨긴다 */
  @media (orientation: landscape) and (max-height: 500px) {
    display: none;
  }
`;

const ViewOnlyNotice = styled.div`
  background-color: #fef3c7;
  color: #92400e;
  border-radius: 0.375rem;
  padding: 0.375rem 0.75rem;
  font-size: 0.8125rem;
  font-weight: 500;
  margin-bottom: 0.5rem;

  /* 고정 패널 폭(190px)에서는 여러 줄로 번져 선수 목록 자리를 먹는다.
     조회 전용 사용자는 기록 버튼이 어차피 동작하지 않으므로 가로에서는 숨긴다. */
  @media (orientation: landscape) and (max-height: 500px) {
    display: none;
  }
`;

const ScoreDisplay = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 1.5rem;
  font-weight: bold;
  margin: 0.5rem 0;

  span.score {
    min-width: 1.5rem;
    text-align: center;
  }

  span.vs {
    margin: 0 0.75rem;
    font-size: 1rem;
    color: #6b7280;
    font-weight: 500;
  }

  @media (orientation: landscape) and (max-height: 500px) {
    margin: 0;
    font-size: 1.25rem;
  }
`;

const SwapButton = styled.button`
  padding: 0.5rem 1rem;
  background-color: #e5e7eb;
  border-radius: 0.5rem;
  font-size: 0.875rem;
  color: #374151;
  transition: all 0.2s;
  margin-top: 0.5rem;
  font-weight: 500;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.1);
  display: flex;
  align-items: center;
  gap: 0.5rem;

  &:hover {
    background-color: #d1d5db;
    transform: translateY(-1px);
    box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
  }

  &:active {
    transform: translateY(1px);
    box-shadow: 0 1px 1px rgba(0, 0, 0, 0.1);
  }

  svg {
    width: 1rem;
    height: 1rem;
  }

  @media (orientation: landscape) and (max-height: 500px) {
    margin-top: 0;
    padding: 0.375rem 0.625rem;
    font-size: 0.8125rem;
  }
`;

const QuarterBar = styled.div`
  display: flex;
  gap: 0.375rem;
  margin-top: 0.5rem;
  align-items: center;

  /* 가로 모드: 쿼터가 늘수록(최대 10개) 칩이 줄바꿈되며 헤더가 무한정 커져,
     높이가 정해진 고정 패널에서 로그 영역이 0까지 깎였다(740x360·10쿼터에서 실측 0px).
     2줄까지만 보이게 상한을 걸어 헤더 높이를 고정하고, 넘치면 칩 영역만 스크롤한다. */
  @media (orientation: landscape) and (max-height: 500px) {
    margin-top: 0;
    flex-wrap: wrap;
    justify-content: center;
    max-height: 4rem;
    overflow-y: auto;
  }
`;

const QuarterChip = styled.button<{ isActive: boolean }>`
  padding: 0.375rem 0.75rem;
  border-radius: 999px;
  font-size: 0.8125rem;
  font-weight: 600;

  /* 좁은 가로 패널에서는 한 줄에 더 들어가도록 줄인다 */
  @media (orientation: landscape) and (max-height: 500px) {
    padding: 0.25rem 0.5rem;
    font-size: 0.75rem;
  }
  background-color: ${props => (props.isActive ? 'var(--primary-color)' : '#e5e7eb')};
  color: ${props => (props.isActive ? 'white' : '#374151')};
  transition: all 0.2s;

  &:disabled {
    cursor: default;
    opacity: 0.6;
  }
`;

const TeamsContainer = styled.div`
  display: grid;
  grid-template-columns: 1fr 0.75fr 1fr;
  gap: 0.5rem;
  flex: 1;
  min-height: 0;
  height: auto;
  overflow: visible;

  /* 가운데 열은 고정 패널이 덮는 자리다 — 폭을 패널과 같게 맞춰 선수 목록이
     패널 밑으로 들어가지 않게 한다 */
  @media (orientation: landscape) and (max-height: 500px) {
    height: auto;
    min-height: 300px;
    grid-template-columns: 1fr var(--record-center-w) 1fr;
    /* 좌상단 뒤로가기 버튼(top 1rem + 높이 2.25rem)이 고정이라, 그만큼 비워두지
       않으면 첫 줄 선수 버튼이 그 밑에 깔려 눌리지 않는다 */
    padding-top: 3.5rem;
  }

  /* 세로 모드: 팀을 좌우 2열로, 기록 피드는 아래 전체 폭으로 배치.

     flex-shrink를 0으로 두는 게 핵심이다. 기본값 flex: 1은 basis 0 + shrink 1이라
     이 그리드가 화면 높이에 맞춰 눌리고, 두 행(선수/로그)이 콘텐츠 크기대로 남은
     공간을 나눠 갖는다. 선수 행은 인원수만큼 계속 커지므로 로그 행이 최소 몫도
     못 받고 밀려났다 — 팀당 18명이면 로그 행 66px(되돌리기 버튼만), 20명이면 26px.
     축소를 막으면 두 행이 각자 자연 높이를 갖고, 넘치는 만큼 Container가 스크롤한다. */
  @media (orientation: portrait) and (max-width: 768px) {
    grid-template-columns: 1fr 1fr;
    flex: 1 0 auto;
    min-height: auto;
  }
`;

const TeamSection = styled.div`
  margin-top: 0.5rem;
  &:nth-child(1) {
    /* 홈팀 섹션 스타일 */
    .team-header {
      justify-content: flex-start;

      h3 {
        order: 1;
        margin-right: 0.5rem;
        margin-left: 0;
      }
    }

    /* 홈팀 버튼 스타일 */
    .player-list, .log-items {
      justify-items: start;
    }
  }

  &:nth-child(3) {
    /* 어웨이팀 섹션 스타일 */
    .team-header {
      justify-content: flex-end;
      text-align: right;

      h3 {
        order: 2;
        margin-right: 0;
        margin-left: 0.5rem;
      }
    }

    /* 어웨이팀 버튼 스타일 */
    .player-list, .log-items {
      justify-items: end;
    }

    /* 어웨이팀 버튼 내부 텍스트 정렬 */
    button {
      text-align: center;
    }
  }

  @media (orientation: portrait) and (max-width: 768px) {
    &:nth-child(1) {
      order: 1;
    }
    &:nth-child(3) {
      order: 2;
    }
  }

`;

const PlayerList = styled.div`
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 0.5rem;
  overflow-y: auto;
  height: auto;
  min-height: 0;
  padding: 0.25rem;

  @media (orientation: landscape) and (max-height: 500px) {
    max-height: none;
  }

  @media (orientation: portrait) and (max-width: 768px) {
    grid-template-columns: repeat(2, 1fr);
  }
`;

const PlayerButton = styled.button<{ isSelected: boolean }>`
  position: relative;
  padding: 0.75rem 0.5rem;
  border-radius: 0.75rem;
  font-size: 0.95rem;
  transition: all 0.2s;
  background-color: ${props => props.isSelected ? 'var(--primary-color)' : '#e8f0fe'};
  color: ${props => props.isSelected ? 'white' : '#1a73e8'};
  height: 3rem;
  font-weight: ${props => props.isSelected ? 'bold' : '500'};
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.1);
  display: flex;
  align-items: center;
  justify-content: center;
  text-align: center;
  line-height: 1.2;
  word-break: break-word;
  width: 100%;

  &:hover {
    background-color: ${props => props.isSelected ? 'var(--hover-color)' : '#d3e3fd'};
    transform: translateY(-2px);
    box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
  }

  &:active {
    transform: translateY(1px);
    box-shadow: 0 1px 1px rgba(0, 0, 0, 0.1);
  }

  @media (max-width: 768px) {
    font-size: 0.9rem;
    padding: 0.75rem 0.5rem;
  }
`;

const ParticipationToggle = styled.span<{ participated: boolean }>`
  position: absolute;
  right: 0.2rem;
  bottom: 0.15rem;
  z-index: 3;
  border-radius: 999px;
  padding: 0.08rem 0.35rem;
  font-size: 0.62rem;
  font-weight: 700;
  line-height: 1.25;
  background: ${(props) => (props.participated ? '#dcfce7' : '#f3f4f6')};
  color: ${(props) => (props.participated ? '#166534' : '#6b7280')};
  border: 1px solid ${(props) => (props.participated ? '#86efac' : '#d1d5db')};
`;

const PlayerBadge = styled.span`
  position: absolute;
  top: 1px;
  right: 1px;
  background: #ef4444;
  color: #fff;
  font-size: 0.75rem;
  font-weight: bold;
  border-radius: 999px;
  padding: 0.1em 0.5em;
  z-index: 2;
  pointer-events: none;
  box-shadow: 0 1px 2px rgba(0,0,0,0.12);
`;

const LogItemsContainer = styled.div`
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 0.5rem;
  overflow-y: auto;
  height: auto;
  min-height: 0;
  padding: 0.25rem;

  @media (orientation: landscape) and (max-height: 500px) {
    max-height: none;
  }

  @media (orientation: portrait) and (max-width: 768px) {
    grid-template-columns: repeat(2, 1fr);
  }
`;

interface LogItemButtonProps {
  isSelected: boolean;
  hasValue: boolean;
  isNegative: boolean;
}

const LogItemButton = styled.button<LogItemButtonProps>`
  padding: 0.75rem 0.5rem;
  border-radius: 0.75rem;
  font-size: 0.95rem;
  text-align: center;
  transition: all 0.2s;
  background-color: ${props => {
    if (props.isSelected) return 'var(--primary-color)';
    if (props.isNegative) return '#fee2e2';
    return props.hasValue ? '#dcfce7' : '#f3f4f6';
  }};
  color: ${props => {
    if (props.isSelected) return 'white';
    if (props.isNegative) return '#dc2626';
    return props.hasValue ? '#16a34a' : '#374151';
  }};
  height: 3rem;
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: ${props => props.isSelected ? 'bold' : 'normal'};
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.1);
  line-height: 1.2;
  word-break: break-word;
  width: 100%;

  &:hover {
    background-color: ${props => {
      if (props.isSelected) return 'var(--hover-color)';
      if (props.isNegative) return '#fecaca';
      return props.hasValue ? '#bbf7d0' : '#e5e7eb';
    }};
    transform: translateY(-2px);
    box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
  }

  &:active {
    transform: translateY(1px);
    box-shadow: 0 1px 1px rgba(0, 0, 0, 0.1);
  }

  @media (max-width: 768px) {
    font-size: 0.9rem;
    padding: 0.75rem 0.5rem;
  }
`;

const TeamHeader = styled.div`
  display: flex;
  align-items: center;
  margin-bottom: 0.5rem;
  height: 2rem;

  h3 {
    font-size: 1rem;
    font-weight: 500;
    color: #6b7280;
    margin-bottom: 0;
    margin-right: 0.5rem;
  }
`;

const TeamFoulBadge = styled.span`
  background: #fee2e2;
  color: #dc2626;
  border-radius: 999px;
  padding: 0.125rem 0.5rem;
  font-size: 0.75rem;
  font-weight: 600;
  white-space: nowrap;
`;

const CancelButton = styled.button`
  padding: 0.75rem 1rem;
  background-color: #f3f4f6;
  border-radius: 0.75rem;
  font-size: 0.95rem;
  color: #374151;
  transition: all 0.2s;
  font-weight: 500;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.1);
  display: flex;
  align-items: center;
  justify-content: center;
  height: 2.5rem;

  &:hover {
    background-color: #e5e7eb;
    transform: translateY(-1px);
    box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
  }

  &:active {
    transform: translateY(1px);
    box-shadow: 0 1px 1px rgba(0, 0, 0, 0.1);
  }

  @media (max-width: 768px) {
    font-size: 0.9rem;
    padding: 0.75rem 1rem;
  }
`;

const LogHistoryContainer = styled.div`
  background: white;
  border-radius: 0.5rem;
  padding: 0.75rem;
  /* 높이는 그리드 행이 stretch로 채워준다. height: 100%를 주면 세로 모드처럼
     행 높이가 콘텐츠 기반일 때 계산이 어긋나 열이 찌그러진다. */
  height: auto;
  min-height: 0;
  /* 스크롤은 안쪽 LogFeed가 맡는다 — 여기서 스크롤하면 되돌리기 버튼까지 같이 밀려 올라간다 */
  overflow: hidden;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;

  @media (orientation: portrait) and (max-width: 768px) {
    grid-column: 1 / -1;
    order: 3;
    max-height: 40vh;
    border: 1px solid var(--border-color);
  }

  /* 가로 모드: 이 그리드 아이템은 행 전체 높이를 그대로 차지하고(=sticky가 움직일
     공간을 만들고), 실제로 따라다니는 건 안쪽 LogSticky다. 그리드 아이템 자신에게
     sticky를 걸면 컨테이닝 블록에 클램프돼 헤더 뒤로 밀려 들어간다. */
  @media (orientation: landscape) and (max-height: 500px) {
    background: transparent;
    padding: 0;
    overflow: visible;
  }
`;

/* 가로 모드에서 되돌리기 버튼과 로그를 헤더 바로 아래에 붙여 따라다니게 하는 래퍼 */
const LogSticky = styled.div`
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  min-height: 0;
  height: 100%;

  /* 헤더와 같은 폭으로 바로 아래에 이어 붙여 하나의 패널처럼 보이게 한다.
     헤더 높이는 ResizeObserver가 --record-header-h로 넘겨준다. */
  @media (orientation: landscape) and (max-height: 500px) {
    position: fixed;
    top: calc(var(--record-gap-top) + var(--record-header-h));
    left: 50%;
    transform: translateX(-50%);
    width: var(--record-center-w);
    z-index: 29;
    height: auto;
    max-height: calc(
      100vh - var(--record-gap-top) - var(--record-header-h) - var(--record-gap-bottom)
    );
    background: white;
    border-radius: 0 0 0.5rem 0.5rem;
    padding: 0 0.5rem 0.5rem;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
  }
`;

/* 로그 목록만 스크롤시켜 되돌리기 버튼이 항상 보이게 한다.
   flex-basis를 auto로 두는 이유: 부모 높이가 정해진 가로·데스크톱에서는 남은 공간을
   채우고, 부모가 콘텐츠 기반인 세로 모드에서는 내용만큼 커진 뒤 부모의 max-height(40vh)
   에서 스크롤로 넘어간다. basis 0(`flex: 1`)이면 후자에서 높이 기여가 0이 된다. */
const LogFeed = styled.div`
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
`;

const LogHistoryItem = styled.div<{ $editable?: boolean }>`
  display: flex;
  align-items: center;
  padding: 0.5rem;
  border-radius: 0.5rem;
  background-color: #f9fafb;
  font-size: 0.75rem;
  /* 길게 누르기로 수정 창을 여는데, 모바일 기본 동작(글자 선택·공유 메뉴)이 끼어들지 않게 막는다 */
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
  cursor: ${(props) => (props.$editable ? 'pointer' : 'default')};

  &:nth-child(odd) {
    background-color: #f3f4f6;
  }
`;

const LogHistoryPlayerName = styled.span`
  font-weight: 500;
  margin-right: 0.5rem;
`;

const LogHistoryActionName = styled.span`
  color: #4b5563;
`;

const LogQuarterLabel = styled.span`
  margin-left: auto;
  color: #9ca3af;
  font-size: 0.6875rem;
  flex-shrink: 0;
`;

const HistoryButtonContainer = styled.div`
  display: flex;
  justify-content: center;
  gap: 1rem;
  margin: 0.25rem 0;
  min-height: 20px;
  align-items: center;
  /* 로그가 길어져도 되돌리기 버튼은 줄어들거나 밀려나지 않는다 */
  flex-shrink: 0;
`;

const HistoryButton = styled.button`
  padding: 0.5rem;
  border-radius: 0.5rem;
  background-color: #f3f4f6;
  color: #374151;
  transition: all 0.2s;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.375rem;
  height: 2.5rem;
  font-size: 0.8125rem;
  font-weight: 500;

  &:hover {
    background-color: #e5e7eb;
    transform: translateY(-1px);
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
    transform: none;
  }

  svg {
    width: 1.25rem;
    height: 1.25rem;
  }
`;

const CoachmarkOverlay = styled.div`
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.75);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 9500;
  padding: 1.5rem;
`;

const CoachmarkBox = styled.div`
  background: white;
  border-radius: 0.75rem;
  padding: 1.5rem;
  max-width: 360px;
  width: 100%;
  text-align: left;

  h3 {
    font-size: 1.125rem;
    font-weight: 700;
    margin-bottom: 0.75rem;
  }

  ol {
    list-style: decimal;
    padding-left: 1.25rem;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    font-size: 0.9375rem;
    line-height: 1.5;
    color: #374151;
    margin-bottom: 1.25rem;

    li {
      list-style: decimal;
    }
  }

  button {
    width: 100%;
    padding: 0.625rem;
    background-color: var(--primary-color);
    color: white;
    border-radius: 0.5rem;
    font-weight: 600;

    &:hover {
      background-color: var(--hover-color);
    }
  }
`;

const EditLogBox = styled.div`
  background: white;
  border-radius: 0.75rem;
  padding: 1.25rem;
  max-width: 480px;
  width: 100%;
  max-height: calc(100vh - 2rem);
  overflow-y: auto;

  h3 {
    font-size: 1.0625rem;
    font-weight: 700;
    margin-bottom: 0.75rem;
  }
`;

const EditSectionTitle = styled.div`
  font-size: 0.8125rem;
  font-weight: 600;
  color: #6b7280;
  margin: 0.75rem 0 0.375rem;
`;

const EditChipGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(5.5rem, 1fr));
  gap: 0.375rem;
`;

const EditChip = styled.button<{ $selected: boolean; $tone?: 'home' | 'away' }>`
  padding: 0.5rem 0.375rem;
  border-radius: 0.5rem;
  font-size: 0.875rem;
  border: 1px solid
    ${(props) =>
      props.$selected
        ? 'var(--primary-color)'
        : props.$tone === 'away'
          ? '#fecaca'
          : '#e5e7eb'};
  background-color: ${(props) => (props.$selected ? 'var(--primary-color)' : 'white')};
  color: ${(props) => (props.$selected ? 'white' : '#374151')};
  font-weight: ${(props) => (props.$selected ? 600 : 400)};
  word-break: break-word;
`;

const EditFooter = styled.div`
  display: flex;
  gap: 0.5rem;
  margin-top: 1.25rem;

  button {
    flex: 1;
    padding: 0.625rem;
    border-radius: 0.5rem;
    font-weight: 600;
  }
`;

const EditCancelButton = styled.button`
  background-color: #f3f4f6;
  color: #374151;
`;

const EditSaveButton = styled.button`
  background-color: var(--primary-color);
  color: white;

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
`;

const QuarterNoticeBox = styled(CoachmarkBox)`
  text-align: center;

  p {
    font-size: 0.9375rem;
    line-height: 1.5;
    color: #374151;
    margin-bottom: 1.25rem;
  }

  button:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
`;

export default function RecordPage() {
  const router = useRouter();
  const params = useParams();
  const user = useAuthStore((state) => state.user);
  const { showToast } = useToast();
  const [game, setGame] = useState<Game | null>(null);
  const [logItems, setLogItems] = useState<LogItem[]>([]);
  const [selectedPlayer, setSelectedPlayer] = useState<number | null>(null);
  const [selectedLogItem, setSelectedLogItem] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedTeam, setSelectedTeam] = useState<"home" | "away" | null>(
    null,
  );
  const [isTeamPositionSwapped, setIsTeamPositionSwapped] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [isChangingQuarter, setIsChangingQuarter] = useState(false);
  const [showCoachmark, setShowCoachmark] = useState(false);
  const headerRef = useRef<HTMLDivElement>(null);
  const isCompactLandscape = useCompactLandscape();
  const [quarterExpanded, setQuarterExpanded] = useState(false);
  const optimisticLogIdRef = useRef(-1);
  // 기록 저장 요청은 서버의 sequence 채번이 겹치지 않도록 한 줄로 세워 순서대로 보낸다.
  // 화면은 응답을 기다리지 않으므로 기록자는 곧바로 다음 입력을 할 수 있다.
  const recordQueueRef = useRef<Promise<void>>(Promise.resolve());
  const pendingRecordsRef = useRef(0);
  // 로컬 변경(기록·취소)이 일어날 때마다 올린다. 그 전에 출발한 백그라운드
  // 새로고침 응답이 방금 넣은 기록을 덮어쓰지 못하게 하는 데 쓴다.
  const localChangeRef = useRef(0);
  // 로그 길게 누르기로 여는 기록 수정 창
  const [editingLog, setEditingLog] = useState<Log | null>(null);
  const [editPlayerId, setEditPlayerId] = useState<number | null>(null);
  const [editLogItemId, setEditLogItemId] = useState<number | null>(null);
  const longPressRef = useRef<{ timer: number | null; x: number; y: number }>({
    timer: null,
    x: 0,
    y: 0,
  });
  // 뒤로가기 후 재진입으로 쿼터가 넘어갔을 때 띄우는 안내. 확인 전에는 기록 입력을 막는다.
  const [quarterNotice, setQuarterNotice] = useState<number | null>(null);
  const resumeCheckedRef = useRef(false);

  // 가로 모드에서 헤더와 기록 패널은 둘 다 position: fixed로 화면에 고정되는데,
  // 기록 패널을 헤더 바로 아래에 놓으려면 헤더의 실제 높이가 필요하다.
  // 쿼터 칩이 좁은 폭에서 줄바꿈돼 높이가 변하므로 상수로 둘 수 없다 — 실측해서
  // CSS 변수로 넘긴다.
  useEffect(() => {
    const el = headerRef.current;
    const container = el?.parentElement;
    if (!el || !container) return;
    const publish = () =>
      container.style.setProperty("--record-header-h", `${el.offsetHeight}px`);
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(el);
    return () => observer.disconnect();
  });

  // 기록 입력은 로그인 + 이 경기가 내 소속 그룹의 경기일 때만 허용한다.
  const canRecord = !!user && !!game && user.groupId === game.groupId;

  const { homeScore, awayScore, foulCount, teamFouls, processedLogs } =
    useMemo(() => {
      const empty = {
        homeScore: 0,
        awayScore: 0,
        foulCount: {} as Record<number, number>,
        teamFouls: { home: 0, away: 0 },
        processedLogs: [] as Array<
          Log & {
            playerName: string;
            actionName: string;
            team: "home" | "away";
          }
        >,
      };
      if (!game) return empty;

      const homePlayerIds = new Set(
        game.homePlayers.map((player) => player.id),
      );
      const playersById = new Map(
        [...game.homePlayers, ...game.awayPlayers].map((player) => [
          player.id,
          player,
        ]),
      );
      const logItemsById = new Map(logItems.map((item) => [item.id, item]));
      const fouls: Record<number, number> = {};
      const currentQuarter = game.currentQuarter ?? 1;
      const foulBucket = (quarter: number) => (quarter >= 4 ? 4 : quarter);
      let home = 0;
      let away = 0;
      let homeTeamFouls = 0;
      let awayTeamFouls = 0;

      const displayLogs = (game.logs ?? []).map((log) => {
        const isHomePlayer = homePlayerIds.has(log.playerId);
        const logItem = logItemsById.get(log.logitemId);

        if (logItem) {
          if (isHomePlayer) home += logItem.value;
          else away += logItem.value;
        }

        if (logItem?.name === "파울") {
          fouls[log.playerId] = (fouls[log.playerId] ?? 0) + 1;
          if (foulBucket(log.quarter ?? 1) === foulBucket(currentQuarter)) {
            if (isHomePlayer) homeTeamFouls += 1;
            else awayTeamFouls += 1;
          }
        }

        return {
          ...log,
          playerName: playersById.get(log.playerId)?.name ?? "알 수 없음",
          actionName: logItem?.name ?? "알 수 없음",
          team: isHomePlayer ? ("home" as const) : ("away" as const),
        };
      });

      return {
        homeScore: home,
        awayScore: away,
        foulCount: fouls,
        teamFouls: { home: homeTeamFouls, away: awayTeamFouls },
        processedLogs: displayLogs.reverse(),
      };
    }, [game, logItems]);

  const fetchGameData = async () => {
    try {
      // 먼저 게임 데이터를 가져옵니다
      const gameResponse = await api.get(`/game/${params.id}`);
      setGame((prev) => mergeServerGame(prev, gameResponse.data));

      // 게임 데이터를 받은 후 logItems를 가져옵니다
      const logItemsResponse = await api.get(`/logitem?groupId=${gameResponse.data.groupId}`);
      setLogItems(logItemsResponse.data);
    } catch (error) {
      console.error("데이터를 불러오는데 실패했습니다:", error);
      showToast("게임 정보를 불러오지 못했습니다.", "error");
    } finally {
      setLoading(false);
    }
  };

  const refreshGame = async () => {
    if (!params.id || pendingRecordsRef.current > 0) return;
    const startedAt = localChangeRef.current;
    try {
      const response = await api.get<Game>(`/game/${params.id}`);
      // 요청이 나가 있는 동안 기록이 들어왔다면 이 응답은 이미 낡았다 — 버린다.
      if (pendingRecordsRef.current > 0 || startedAt !== localChangeRef.current) {
        return;
      }
      setGame((prev) => mergeServerGame(prev, response.data));
    } catch {
      // Background roster refresh failures must not interrupt live recording.
    }
  };

  // 전역 헤더를 숨기는 useEffect
  useEffect(() => {
    // 헤더 숨기기
    document.body.classList.add('hide-header');

    // 컴포넌트 언마운트 시 클래스 제거
    return () => {
      document.body.classList.remove('hide-header');
    };
  }, []);

  // 첫 방문 코치마크
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!localStorage.getItem(COACHMARK_STORAGE_KEY)) {
      setShowCoachmark(true);
    }
  }, []);

  const dismissCoachmark = () => {
    localStorage.setItem(COACHMARK_STORAGE_KEY, "1");
    setShowCoachmark(false);
  };

  // 스타일 요소 추가
  useEffect(() => {
    // 스타일 태그 생성
    const styleTag = document.createElement('style');
    styleTag.innerHTML = `
      body.hide-header header {
        display: none !important;
      }
      body.hide-header {
        margin-top: 0 !important;
        padding-top: 0 !important;
      }
      body.hide-header main {
        padding-top: 0 !important;
        margin-top: 0 !important;
        height: 100vh !important;
      }
      .full-height {
        height: calc(100vh - 2rem) !important;
        display: flex;
        flex-direction: column;
      }
    `;

    // head에 스타일 태그 추가
    document.head.appendChild(styleTag);

    // 컴포넌트 언마운트 시 스타일 태그 제거
    return () => {
      if (styleTag.parentNode) {
        styleTag.parentNode.removeChild(styleTag);
      }
    };
  }, []);

  useEffect(() => {
    if (params.id) {
      fetchGameData();
    }
  }, [params.id]);

  // 뒤로가기(화면의 < 버튼, 브라우저/안드로이드 뒤로가기)로 나가는 순간을 표시해 둔다.
  // 언마운트 cleanup이 아니라 popstate로 잡는 이유: 개발 모드 StrictMode의
  // 가짜 언마운트에서도 cleanup이 돌아 첫 진입부터 쿼터가 넘어가 버린다.
  const markLeftByBack = () => {
    if (!params.id) return;
    sessionStorage.setItem(leftByBackKey(String(params.id)), "1");
  };

  useEffect(() => {
    if (!params.id) return;
    window.addEventListener("popstate", markLeftByBack);
    return () => window.removeEventListener("popstate", markLeftByBack);
  }, [params.id]);

  // 뒤로가기로 나갔다가 다시 들어오면 다음 쿼터로 넘기고 안내를 띄운다.
  useEffect(() => {
    if (!game || resumeCheckedRef.current) return;
    resumeCheckedRef.current = true;

    const key = leftByBackKey(game.id);
    if (!sessionStorage.getItem(key)) return;
    sessionStorage.removeItem(key);

    if (!canRecord || game.status !== "IN_PROGRESS") return;
    const current = game.currentQuarter ?? 1;
    if (current >= AUTO_ADVANCE_LAST_QUARTER) return;
    // 현재 쿼터에 기록이 하나도 없으면 실수로 나갔다 온 것으로 보고 넘기지 않는다.
    const hasLogsInCurrent = (game.logs ?? []).some(
      (log) => (log.quarter ?? 1) === current,
    );
    if (!hasLogsInCurrent) return;

    const next = current + 1;
    setQuarterNotice(next);
    handleQuarterChange(next).then((ok) => {
      if (!ok) setQuarterNotice(null);
    });
  }, [game, canRecord]);

  // Team edits can happen in another tab or device while this screen is open.
  // 기록할 때마다 타이머를 다시 만들지 않도록 최신 refreshGame은 ref로 읽는다.
  const refreshGameRef = useRef(refreshGame);
  refreshGameRef.current = refreshGame;
  useEffect(() => {
    if (!params.id || !game || game.status !== 'IN_PROGRESS') return;
    const timer = window.setInterval(() => refreshGameRef.current(), 5000);
    return () => window.clearInterval(timer);
  }, [params.id, game?.status]);

  const handleParticipationToggle = async (
    playerId: number,
    participated: boolean,
  ) => {
    if (!game || !canRecord || game.status !== 'IN_PROGRESS') return;
    try {
      await api.patch(
        `/game/${game.id}/players/${playerId}/participation`,
        { participated: !participated },
      );
      setGame((prev) => prev ? {
        ...prev,
        homePlayers: prev.homePlayers.map((player) =>
          player.id === playerId ? { ...player, participated: !participated } : player,
        ),
        awayPlayers: prev.awayPlayers.map((player) =>
          player.id === playerId ? { ...player, participated: !participated } : player,
        ),
      } : prev);
    } catch (error: any) {
      const message = error?.response?.data?.message ?? '출전 여부를 변경하지 못했습니다.';
      showToast(Array.isArray(message) ? message.join(' / ') : message, 'error');
    }
  };
  const handlePlayerSelect = (playerId: number, team: 'home' | 'away') => {
    if (quarterNotice !== null) return;
    if (!canRecord) {
      showToast(
        user
          ? "소속 그룹의 경기만 기록할 수 있습니다."
          : "기록 입력은 로그인이 필요합니다.",
        "error"
      );
      return;
    }
    // 이미 선택된 선수를 다시 클릭하면 선택 해제
    if (selectedPlayer === playerId) {
      setSelectedPlayer(null);
      setSelectedTeam(null);
      setSelectedLogItem(null);
    } else {
      setSelectedPlayer(playerId);
      setSelectedTeam(team);
    }
  };

  const handleLogItemSelect = (logItemId: number) => {
    if (quarterNotice !== null) return;
    handleRecordLog(logItemId);
  };

  const handleRecordLog = (logItemId: number) => {
    if (!selectedPlayer || !game) return;

    const logItem = logItems.find((item) => item.id === logItemId);
    if (!logItem) return;

    const playerId = selectedPlayer;
    const isFirstLog = (game.logs ?? []).length === 0;
    const optimisticId = optimisticLogIdRef.current--;
    const optimisticLog = {
      id: optimisticId,
      groupId: game.groupId,
      gameId: game.id,
      playerId,
      logitemId: logItemId,
      quarter: game.currentQuarter ?? 1,
    } as Log;

    // 네트워크 왕복을 기다리지 않고 점수·파울·기록 피드를 즉시 갱신하고,
    // 선택도 바로 풀어 기록자가 다음 선수를 곧장 누를 수 있게 한다.
    localChangeRef.current += 1;
    pendingRecordsRef.current += 1;
    setIsRecording(true);
    setGame((prev) =>
      prev ? { ...prev, logs: [...(prev.logs ?? []), optimisticLog] } : prev,
    );
    setSelectedPlayer(null);
    setSelectedTeam(null);
    setSelectedLogItem(null);

    const send = async () => {
      try {
        const response = await api.post(
          "/log",
          {
            gameId: game.id,
            playerId,
            logitemId: logItemId,
            groupId: game.groupId,
          },
          {
            headers: {
              Authorization: `Bearer ${user?.accessToken}`,
            },
          },
        );

        // 이 경기의 첫 로그 = 이 팀이 기록에 성공한 순간. 활성화 지표로 계측한다.
        // (logitem 미시드로 기록 자체가 불가능했던 2026-08 사고를 조기에 잡기 위한 장치)
        // PII 금지 규약에 따라 숫자 id만 보낸다 — 그룹명·선수명은 넣지 않는다.
        // 참고: 오입력 후 되돌리기(undo)로 로그를 전부 지운 뒤 재기록하면 같은 경기에서 재발화한다.
        // 중복 제거를 하지 않는 이유는 그룹 단위 활성화 판정을 주간 리포트 SQL이 맡기 때문이고,
        // 이 GA 이벤트는 깔때기 가시화(funnel visualization)용이다.
        if (isFirstLog) {
          track("first_log_recorded", { game_id: game.id });
        }
        // 전체 재조회 대신 응답으로 받은 로그를 로컬 상태에 반영해
        // 경기 중 기록 지연과 화면 깜빡임을 줄인다.
        const created = response.data;
        if (created && typeof created === "object" && "id" in created) {
          const newLog = {
            ...created,
            playerId: created.playerId ?? playerId,
            logitemId: created.logitemId ?? logItemId,
          } as Log;
          setGame((prev) =>
            prev
              ? {
                  ...prev,
                  // 서버가 찍어준 쿼터가 로컬 표시와 다르면 서버 기준으로 보정
                  currentQuarter:
                    typeof created.quarter === "number"
                      ? created.quarter
                      : prev.currentQuarter,
                  logs: (prev.logs ?? []).map((log) =>
                    log.id === optimisticId ? newLog : log,
                  ),
                  homePlayers: prev.homePlayers.map((player) =>
                    player.id === playerId
                      ? { ...player, participated: true }
                      : player,
                  ),
                  awayPlayers: prev.awayPlayers.map((player) =>
                    player.id === playerId
                      ? { ...player, participated: true }
                      : player,
                  ),
                }
              : prev,
          );
        } else {
          await fetchGameData();
        }
      } catch (error) {
        // 서버 저장에 실패하면 먼저 보여준 임시 기록만 제거한다.
        setGame((prev) =>
          prev
            ? {
                ...prev,
                logs: (prev.logs ?? []).filter((log) => log.id !== optimisticId),
              }
            : prev,
        );
        console.error("기록 저장에 실패했습니다:", error);
        showToast("기록 저장에 실패했습니다. 다시 시도해주세요.", "error");
      } finally {
        localChangeRef.current += 1;
        pendingRecordsRef.current -= 1;
        if (pendingRecordsRef.current === 0) setIsRecording(false);
      }
    };

    recordQueueRef.current = recordQueueRef.current.then(send);
  };

  // 아직 서버에 저장되지 않은 임시 기록(음수 id)은 고칠 대상이 없으므로 제외한다.
  const canEditLog = (log: Log) => canRecord && log.id > 0;

  const cancelLongPress = () => {
    if (longPressRef.current.timer !== null) {
      window.clearTimeout(longPressRef.current.timer);
      longPressRef.current.timer = null;
    }
  };

  const startLongPress = (event: React.PointerEvent, log: Log) => {
    if (!canEditLog(log) || quarterNotice !== null) return;
    cancelLongPress();
    longPressRef.current.x = event.clientX;
    longPressRef.current.y = event.clientY;
    longPressRef.current.timer = window.setTimeout(() => {
      longPressRef.current.timer = null;
      navigator.vibrate?.(30);
      setEditingLog(log);
      setEditPlayerId(log.playerId);
      setEditLogItemId(log.logitemId);
    }, 500);
  };

  // 로그 목록을 스크롤하려고 손가락을 움직이면 길게 누르기로 보지 않는다.
  const moveLongPress = (event: React.PointerEvent) => {
    if (longPressRef.current.timer === null) return;
    const dx = event.clientX - longPressRef.current.x;
    const dy = event.clientY - longPressRef.current.y;
    if (dx * dx + dy * dy > 100) cancelLongPress();
  };

  const closeEditLog = () => {
    setEditingLog(null);
    setEditPlayerId(null);
    setEditLogItemId(null);
  };

  const handleSaveEditLog = () => {
    if (!editingLog || !game || editPlayerId === null || editLogItemId === null) return;
    const original = editingLog;
    const changes: { playerId?: number; logitemId?: number } = {};
    if (editPlayerId !== original.playerId) changes.playerId = editPlayerId;
    if (editLogItemId !== original.logitemId) changes.logitemId = editLogItemId;
    closeEditLog();
    if (Object.keys(changes).length === 0) return;

    const applyToLog = (fields: { playerId: number; logitemId: number }) =>
      setGame((prev) =>
        prev
          ? {
              ...prev,
              logs: (prev.logs ?? []).map((log) =>
                log.id === original.id ? { ...log, ...fields } : log,
              ),
            }
          : prev,
      );

    // 점수·파울·로그를 즉시 고쳐 보여주고, 저장은 기록 입력과 같은 줄에 세워 보낸다.
    localChangeRef.current += 1;
    pendingRecordsRef.current += 1;
    setIsRecording(true);
    applyToLog({ playerId: editPlayerId, logitemId: editLogItemId });

    const send = async () => {
      try {
        await api.patch(`/log/${original.id}`, changes);
        if (changes.playerId !== undefined) {
          const playerId = changes.playerId;
          setGame((prev) =>
            prev
              ? {
                  ...prev,
                  homePlayers: prev.homePlayers.map((player) =>
                    player.id === playerId ? { ...player, participated: true } : player,
                  ),
                  awayPlayers: prev.awayPlayers.map((player) =>
                    player.id === playerId ? { ...player, participated: true } : player,
                  ),
                }
              : prev,
          );
        }
      } catch (error: any) {
        applyToLog({ playerId: original.playerId, logitemId: original.logitemId });
        console.error("기록 수정에 실패했습니다:", error);
        const message = error?.response?.data?.message ?? "기록 수정에 실패했습니다. 다시 시도해주세요.";
        showToast(Array.isArray(message) ? message.join(" / ") : message, "error");
      } finally {
        localChangeRef.current += 1;
        pendingRecordsRef.current -= 1;
        if (pendingRecordsRef.current === 0) setIsRecording(false);
      }
    };

    recordQueueRef.current = recordQueueRef.current.then(send);
  };

  const handleCancel = () => {
    setSelectedPlayer(null);
    setSelectedTeam(null);
    setSelectedLogItem(null);
  };

  // 실행 취소
  const handleUndo = async () => {
    if (pendingRecordsRef.current > 0 || quarterNotice !== null) return;
    if (!game || !game.logs || game.logs.length === 0) return;
    if (!canRecord) {
      showToast(
        user
          ? "소속 그룹의 경기만 기록을 취소할 수 있습니다."
          : "기록 취소는 로그인이 필요합니다.",
        "error"
      );
      return;
    }

    try {
      // 백엔드 API 호출하여 마지막 로그 삭제
      await api.delete(`/log/game/${game.id}/undo`, {
        headers: {
          Authorization: `Bearer ${user?.accessToken}`,
        },
      });

      // 게임 데이터 새로고침 (다른 기록자와의 동시 사용을 고려해 서버 기준으로 갱신)
      const response = await api.get<Game>(`/game/${game.id}`);
      localChangeRef.current += 1;
      setGame((prev) => mergeServerGame(prev, response.data));
      // 성공 토스트를 띄우지 않는다 — 취소된 항목이 로그에서 곧바로 사라지는 것이
      // 이미 피드백이고, 토스트는 화면 하단 정중앙(=가로 모드의 로그 패널 자리)을
      // 3초간 가려 정작 그 확인을 방해했다. 실패했을 때만 알린다.
    } catch (error) {
      console.error("로그 삭제에 실패했습니다:", error);
      showToast("기록 취소에 실패했습니다. 다시 시도해주세요.", "error");
    }
  };

  // 팀 스왑 함수
  const handleSwapTeams = () => {
    setIsTeamPositionSwapped(!isTeamPositionSwapped);
  };

  const handleQuarterChange = async (quarter: number): Promise<boolean> => {
    if (
      !game ||
      !canRecord ||
      game.status !== 'IN_PROGRESS' ||
      quarter === (game.currentQuarter ?? 1)
    )
      return false;
    // 연속 탭으로 인한 쿼터 변경 요청 경합을 막기 위한 in-flight 가드
    if (isChangingQuarter) return false;
    setIsChangingQuarter(true);
    try {
      await api.patch(`/game/${game.id}/quarter`, { quarter }, {
        headers: {
          Authorization: `Bearer ${user?.accessToken}`,
        },
      });
      setGame(prev => (prev ? { ...prev, currentQuarter: quarter } : prev));
      return true;
    } catch (error) {
      console.error("쿼터 변경에 실패했습니다:", error);
      showToast("쿼터 변경에 실패했습니다. 다시 시도해주세요.", "error");
      return false;
    } finally {
      setIsChangingQuarter(false);
    }
  };

  if (loading) return <div style={{ padding: "2rem", textAlign: "center", color: "#6b7280" }}>로딩 중...</div>;
  if (!game) return <div style={{ padding: "2rem", textAlign: "center", color: "#6b7280" }}>게임을 찾을 수 없습니다.</div>;

  // 현재 위치에 따른 팀 데이터
  const leftTeam = isTeamPositionSwapped ?
    { name: game.awayTeamName, players: game.awayPlayers.filter((p) => p.active !== false), type: 'away' as const, score: awayScore } :
    { name: game.homeTeamName, players: game.homePlayers.filter((p) => p.active !== false), type: 'home' as const, score: homeScore };

  const rightTeam = isTeamPositionSwapped ?
    { name: game.homeTeamName, players: game.homePlayers.filter((p) => p.active !== false), type: 'home' as const, score: homeScore } :
    { name: game.awayTeamName, players: game.awayPlayers.filter((p) => p.active !== false), type: 'away' as const, score: awayScore };

  return (
    <>
      {showCoachmark && (
        <CoachmarkOverlay onClick={dismissCoachmark}>
          <CoachmarkBox role="dialog" aria-modal="true" aria-label="기록 방법 안내" onClick={(e) => e.stopPropagation()}>
            <h3>🏀 경기 기록 방법</h3>
            <ol>
              <li><strong>선수 버튼</strong>을 누르면 기록 항목 목록으로 바뀝니다.</li>
              <li><strong>기록 항목</strong>(2점, 어시, 리바 등)을 누르면 즉시 저장됩니다.</li>
              <li>잘못 입력했다면 가운데 <strong>↩ 되돌리기</strong> 버튼으로 취소하세요.</li>
              <li>지난 기록은 로그 목록에서 <strong>길게 누르면</strong> 선수·항목을 고칠 수 있습니다.</li>
              <li>기록 입력은 <strong>로그인</strong>이 필요합니다.</li>
            </ol>
            <button onClick={dismissCoachmark}>시작하기</button>
          </CoachmarkBox>
        </CoachmarkOverlay>
      )}
      {quarterNotice !== null && (
        // 바깥 영역 클릭으로는 닫히지 않는다 — 확인 버튼을 눌러야 기록할 수 있다.
        <CoachmarkOverlay>
          <QuarterNoticeBox role="alertdialog" aria-modal="true" aria-labelledby="quarter-notice-title">
            <h3 id="quarter-notice-title">{formatQuarter(quarterNotice)} 시작</h3>
            <p>
              기록 화면에 다시 들어와 <strong>{formatQuarter(quarterNotice)}</strong>로 넘어갔습니다.
              <br />
              확인을 누르면 {formatQuarter(quarterNotice)} 기록을 입력할 수 있습니다.
            </p>
            <button
              onClick={() => setQuarterNotice(null)}
              disabled={isChangingQuarter}
              autoFocus
            >
              {isChangingQuarter ? "쿼터 변경 중..." : "확인"}
            </button>
          </QuarterNoticeBox>
        </CoachmarkOverlay>
      )}
      {editingLog && (
        <CoachmarkOverlay onClick={closeEditLog}>
          <EditLogBox
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-log-title"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 id="edit-log-title">기록 수정 ({formatQuarter(editingLog.quarter)})</h3>
            {[leftTeam, rightTeam].map((team) => (
              <div key={team.type}>
                <EditSectionTitle>{team.name}</EditSectionTitle>
                <EditChipGrid>
                  {team.players.map((player) => (
                    <EditChip
                      key={player.id}
                      type="button"
                      $tone={team.type}
                      $selected={editPlayerId === player.id}
                      onClick={() => setEditPlayerId(player.id)}
                    >
                      {player.name}
                    </EditChip>
                  ))}
                </EditChipGrid>
              </div>
            ))}
            <EditSectionTitle>기록 항목</EditSectionTitle>
            <EditChipGrid>
              {logItems.map((item) => (
                <EditChip
                  key={item.id}
                  type="button"
                  $selected={editLogItemId === item.id}
                  onClick={() => setEditLogItemId(item.id)}
                >
                  {item.name}
                </EditChip>
              ))}
            </EditChipGrid>
            <EditFooter>
              <EditCancelButton type="button" onClick={closeEditLog}>
                취소
              </EditCancelButton>
              <EditSaveButton
                type="button"
                onClick={handleSaveEditLog}
                disabled={
                  editPlayerId === null ||
                  editLogItemId === null ||
                  (editPlayerId === editingLog.playerId &&
                    editLogItemId === editingLog.logitemId)
                }
              >
                저장
              </EditSaveButton>
            </EditFooter>
          </EditLogBox>
        </CoachmarkOverlay>
      )}
      <Container className="full-height">
      {/* 아이콘만 남으므로 스크린리더용 이름을 aria-label로 따로 준다 */}
      <BackButton
        onClick={() => {
          markLeftByBack();
          router.back();
        }}
        aria-label="뒤로 가기"
      >
        {'<'}
      </BackButton>
      <GameInfoHeader ref={headerRef}>
        <GameName>{`${game.homeTeamName} vs ${game.awayTeamName}`}</GameName>
        {!canRecord && (
          <ViewOnlyNotice>
            {user
              ? "조회 전용 — 소속 그룹의 경기만 기록할 수 있습니다"
              : "조회 전용 — 기록 입력은 로그인이 필요합니다"}
          </ViewOnlyNotice>
        )}
        <ScoreDisplay>
          <span className="score">{leftTeam.score}</span>
          <span className="vs">vs</span>
          <span className="score">{rightTeam.score}</span>
        </ScoreDisplay>
        {(() => {
          const currentQuarter = game.currentQuarter ?? 1;
          // 연장 쿼터에 로그가 하나라도 있으면, 다른 쿼터로 이동해도
          // 해당 연장 칩이 사라지지 않도록 로그의 최대 쿼터까지 표시한다.
          const maxLoggedQuarter = (game.logs ?? []).reduce(
            (max, log) => Math.max(max, log.quarter ?? 1),
            1,
          );
          const chips = Array.from(
            { length: Math.max(4, currentQuarter, maxLoggedQuarter) },
            (_, i) => i + 1,
          );
          const quarterLocked = !canRecord || game.status !== 'IN_PROGRESS' || isChangingQuarter;
          // 좁은 가로 화면에서는 현재 쿼터 주변만 펼치고 나머지는 접는다.
          // 접힌 칩이 있으면 '···'로 펼칠 수 있게 한다(펼친 뒤에는 다시 접기).
          const collapsing = isCompactLandscape && !quarterExpanded;
          const visibleChips = collapsing
            ? chips.filter(q => Math.abs(q - currentQuarter) <= QUARTER_WINDOW)
            : chips;
          const hiddenCount = chips.length - visibleChips.length;
          const label = isCompactLandscape ? formatQuarterShort : formatQuarter;
          return (
            <QuarterBar>
              {visibleChips.map(q => (
                <QuarterChip
                  key={q}
                  isActive={q === currentQuarter}
                  disabled={quarterLocked}
                  onClick={() => handleQuarterChange(q)}
                >
                  {label(q)}
                </QuarterChip>
              ))}
              {isCompactLandscape && (hiddenCount > 0 || quarterExpanded) && (
                <QuarterChip
                  isActive={false}
                  onClick={() => setQuarterExpanded(prev => !prev)}
                  aria-label={quarterExpanded ? '쿼터 목록 접기' : `쿼터 ${hiddenCount}개 더 보기`}
                  title={quarterExpanded ? '접기' : '전체 쿼터 보기'}
                >
                  {quarterExpanded ? '접기' : '···'}
                </QuarterChip>
              )}
              {currentQuarter >= 4 && currentQuarter < 10 && (
                <QuarterChip
                  isActive={false}
                  disabled={quarterLocked}
                  onClick={() => handleQuarterChange(currentQuarter + 1)}
                >
                  {isCompactLandscape ? '+OT' : '+연장'}
                </QuarterChip>
              )}
            </QuarterBar>
          );
        })()}
        <SwapButton onClick={handleSwapTeams}>
          <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M7.5 21 3 16.5m0 0L7.5 12M3 16.5h13.5m0-13.5L21 7.5m0 0L16.5 12M21 7.5H7.5" />
          </svg>
          팀 위치 바꾸기
        </SwapButton>
      </GameInfoHeader>



      <TeamsContainer>
        {/* 왼쪽 팀 영역 */}
        <TeamSection>
          <TeamHeader className="team-header">
            {selectedTeam !== leftTeam.type ? (
              <>
                <h3>{`${leftTeam.type === 'home' ? '홈팀' : '어웨이팀'} (${leftTeam.name})`}</h3>
                <TeamFoulBadge title="현재 쿼터 팀파울 (연장은 4쿼터에 합산)">
                  팀파울 {teamFouls[leftTeam.type]}
                </TeamFoulBadge>
              </>
            ) : (
              <CancelButton onClick={handleCancel}>취소</CancelButton>
            )}
          </TeamHeader>
          {selectedTeam !== leftTeam.type ? (
            <PlayerList className="player-list">
              {leftTeam.players.map((player) => (
                <PlayerButton
                  key={player.id}
                  isSelected={selectedPlayer === player.id}
                  onClick={() => handlePlayerSelect(player.id, leftTeam.type)}
                >
                  {player.name}
                  {canRecord && game.status === 'IN_PROGRESS' && (
                    <ParticipationToggle
                      participated={player.participated === true}
                      role="button"
                      tabIndex={0}
                      onClick={(event) => {
                        event.stopPropagation();
                        handleParticipationToggle(player.id, player.participated === true);
                      }}
                      aria-label={`${player.name} ${player.participated ? '미출전 처리' : '출전 처리'}`}
                    >
                      {player.participated ? '출전' : '미출전'}
                    </ParticipationToggle>
                  )}
                  {(foulCount[player.id] ?? 0) > 0 && (
                    <PlayerBadge title="파울 수">{foulCount[player.id]}</PlayerBadge>
                  )}
                </PlayerButton>
              ))}
            </PlayerList>
          ) : (
            <LogItemsContainer className="log-items">
              {logItems.map((item) => (
                <LogItemButton
                  key={item.id}
                  isSelected={selectedLogItem === item.id}
                  hasValue={item.value !== 0}
                  isNegative={["파울", "턴오버"].includes(item.name)}
                  onClick={() => handleLogItemSelect(item.id)}
                >
                  {item.name}
                </LogItemButton>
              ))}
            </LogItemsContainer>
          )}
        </TeamSection>

        {/* 로그 히스토리 컴포넌트 - 가운데 배치 */}

        <LogHistoryContainer>
          <LogSticky>
          <HistoryButtonContainer>
          <HistoryButton
            onClick={handleUndo}
            disabled={isRecording || !game?.logs || game.logs.length === 0}
            title="마지막 기록 취소"
            aria-label="마지막 기록 취소"
          >
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 15 3 9m0 0 6-6M3 9h12a6 6 0 0 1 0 12h-3" />
            </svg>
            되돌리기
          </HistoryButton>
          </HistoryButtonContainer>
          <LogFeed>
            {processedLogs.map((log, index) => (
              <LogHistoryItem
                key={log.id || index}
                $editable={canEditLog(log)}
                title={canEditLog(log) ? "길게 눌러 수정" : undefined}
                onPointerDown={(event) => startLongPress(event, log)}
                onPointerMove={moveLongPress}
                onPointerUp={cancelLongPress}
                onPointerLeave={cancelLongPress}
                onPointerCancel={cancelLongPress}
                onContextMenu={(event) => {
                  if (canEditLog(log)) event.preventDefault();
                }}
              >
                <LogHistoryPlayerName style={{
                  color: log.team === 'home' ? 'var(--primary-color)' : '#ef4444'
                }}>
                  {log.playerName}
                </LogHistoryPlayerName>
                <LogHistoryActionName>{log.actionName}</LogHistoryActionName>
                <LogQuarterLabel>{formatQuarter(log.quarter)}</LogQuarterLabel>
              </LogHistoryItem>
            ))}
            {processedLogs.length === 0 && (
              <LogHistoryItem>기록된 로그가 없습니다.</LogHistoryItem>
            )}
          </LogFeed>
          </LogSticky>
        </LogHistoryContainer>

        {/* 오른쪽 팀 영역 */}
        <TeamSection>
          <TeamHeader className="team-header">
            {selectedTeam !== rightTeam.type ? (
              <>
                <h3>{`${rightTeam.type === 'home' ? '홈팀' : '어웨이팀'} (${rightTeam.name})`}</h3>
                <TeamFoulBadge title="현재 쿼터 팀파울 (연장은 4쿼터에 합산)">
                  팀파울 {teamFouls[rightTeam.type]}
                </TeamFoulBadge>
              </>
            ) : (
              <CancelButton onClick={handleCancel}>취소</CancelButton>
            )}
          </TeamHeader>
          {selectedTeam !== rightTeam.type ? (
            <PlayerList className="player-list">
              {rightTeam.players.map((player) => (
                <PlayerButton
                  key={player.id}
                  isSelected={selectedPlayer === player.id}
                  onClick={() => handlePlayerSelect(player.id, rightTeam.type)}
                >
                  {player.name}
                  {canRecord && game.status === 'IN_PROGRESS' && (
                    <ParticipationToggle
                      participated={player.participated === true}
                      role="button"
                      tabIndex={0}
                      onClick={(event) => {
                        event.stopPropagation();
                        handleParticipationToggle(player.id, player.participated === true);
                      }}
                      aria-label={`${player.name} ${player.participated ? '미출전 처리' : '출전 처리'}`}
                    >
                      {player.participated ? '출전' : '미출전'}
                    </ParticipationToggle>
                  )}
                  {(foulCount[player.id] ?? 0) > 0 && (
                    <PlayerBadge title="파울 수">{foulCount[player.id]}</PlayerBadge>
                  )}
                </PlayerButton>
              ))}
            </PlayerList>
          ) : (
            <LogItemsContainer className="log-items">
              {logItems.map((item) => (
                <LogItemButton
                  key={item.id}
                  isSelected={selectedLogItem === item.id}
                  hasValue={item.value !== 0}
                  isNegative={["파울", "턴오버"].includes(item.name)}
                  onClick={() => handleLogItemSelect(item.id)}
                >
                  {item.name}
                </LogItemButton>
              ))}
            </LogItemsContainer>
          )}
        </TeamSection>
      </TeamsContainer>
    </Container>
    </>
  );
}
