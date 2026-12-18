"use client";

import React, { useState, useEffect } from "react";
import { useGroupStore } from "../stores/groupStore";
import { api } from "@/lib/axios";
import * as S from "./styles/RankingStyles";
import RankingLeaders, {
  leaderCategories,
  RankingCategory,
} from "./components/RankingLeaders";
import EmptyState from "../components/EmptyState";
import NoGroupSelected from "../components/NoGroupSelected";
import { useMounted } from "../lib/useMounted";
import SeasonSelector from "../components/SeasonSelector";
import {
  useSeasonStore,
  resolveSeasonSelection,
  seasonQuery,
  SeasonSelection,
} from "../stores/seasonStore";
import { fetchSeasons, Season } from "@/lib/seasonApi";
import { useAuthStore } from "../stores/useAuthStore";

export default function Rankings() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<number | null>(null);
  const [selectedTab, setSelectedTab] = useState<"total" | "average">("total");
  const [rankings, setRankings] = useState<RankingCategory[]>([]);
  // 무료 플랜 응답이면 최근 N일(windowDays)만 집계됐고 전체 순위표가 잠긴다.
  // 판정은 보는 대상 그룹 기준이라 내 구독 상태가 아니라 응답의 locked를 쓴다.
  const [lockedWindowDays, setLockedWindowDays] = useState<number | null>(null);
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [currentSeasonId, setCurrentSeasonId] = useState<number | null>(null);
  const [selection, setSelection] = useState<SeasonSelection>("all");

  const { selectedGroup, setSelectedGroup, groups, setGroups } =
    useGroupStore();
  const { selectionByGroup, setSelection: persistSelection } = useSeasonStore();
  const user = useAuthStore((state) => state.user);
  const canManage = !!user && user.groupId === selectedGroup;
  const mounted = useMounted();

  // 그룹 목록 가져오기
  useEffect(() => {
    const fetchGroups = async () => {
      try {
        const response = await api.get("/group/all");
        const groupData = response.data;
        setGroups(groupData);
      } catch (err) {
        console.error("그룹 데이터를 불러오는데 실패했습니다:", err);
        setError("그룹 데이터를 불러오는데 실패했습니다.");
      }
    };

    fetchGroups();
  }, []);

  // 시즌 선택이 해석된 그룹. selectedGroup과 같을 때만 랭킹을 조회한다 —
  // 해석 전 초기값('all')으로 전체 기록을 먼저 불러오지 않게 한다.
  const [seasonsGroupId, setSeasonsGroupId] = useState<number | null>(null);
  const latestGroupRef = React.useRef(selectedGroup);
  latestGroupRef.current = selectedGroup;
  const seasonsReady = !!selectedGroup && seasonsGroupId === selectedGroup;

  // 시즌 목록을 받아 저장된 선택을 해석한다.
  const loadSeasons = React.useCallback(async () => {
    const groupId = selectedGroup;
    if (!groupId) return;
    let next: SeasonSelection = "all";
    try {
      const data = await fetchSeasons(groupId);
      if (latestGroupRef.current !== groupId) return; // 그 사이 그룹이 바뀜
      setSeasons(data.seasons);
      setCurrentSeasonId(data.currentSeasonId);
      next = resolveSeasonSelection(
        selectionByGroup[groupId],
        data.seasons,
        data.currentSeasonId,
      );
    } catch (err) {
      // 시즌 조회 실패는 전체 기간으로 폴백한다 — 랭킹 자체는 보여준다.
      console.error("시즌 목록을 불러오지 못했습니다:", err);
      if (latestGroupRef.current !== groupId) return;
      setSeasons([]);
      setCurrentSeasonId(null);
    }
    setSelection(next);
    setSeasonsGroupId(groupId);
  }, [selectedGroup, selectionByGroup]);

  useEffect(() => {
    loadSeasons();
  }, [selectedGroup]);

  // 랭킹 데이터 가져오기 — 시즌 선택이 해석된 뒤에만, 마지막 요청의 응답만 반영한다.
  useEffect(() => {
    if (!selectedGroup) {
      setLoading(false);
      return;
    }
    if (!seasonsReady) {
      setLoading(true);
      return;
    }
    let stale = false;
    const fetchRankings = async () => {
      try {
        setLoading(true);
        setError(null);
        const response = await api.get(
          `/log/rankings?groupId=${selectedGroup}${seasonQuery(selection)}`,
        );
        if (stale) return;
        setRankings(response.data.rankings ?? []);
        setLockedWindowDays(
          response.data.locked ? (response.data.windowDays ?? 30) : null,
        );
      } catch (err) {
        if (stale) return;
        console.error("랭킹 데이터를 불러오는데 실패했습니다:", err);
        setError("랭킹 데이터를 불러오는데 실패했습니다.");
      } finally {
        if (!stale) setLoading(false);
      }
    };

    fetchRankings();
    return () => {
      stale = true;
    };
  }, [selectedGroup, selection, seasonsReady]);

  const handleSeasonChange = (next: SeasonSelection) => {
    setSelection(next);
    if (selectedGroup) persistSelection(selectedGroup, next);
  };

  if (!mounted) return null;

  // 그룹이 선택되지 않은 경우의 UI
  if (!selectedGroup && !loading) {
    return <NoGroupSelected />;
  }

  return (
    <S.Container>
      <S.Toolbar>
        <S.PageTitle>랭킹</S.PageTitle>
        {selectedGroup && (
          <S.SeasonSlot>
            <SeasonSelector
              groupId={selectedGroup}
              seasons={seasons}
              currentSeasonId={currentSeasonId}
              selection={selection}
              canManage={canManage}
              onChange={handleSeasonChange}
              onSeasonsChanged={loadSeasons}
              lockedWindowDays={lockedWindowDays}
            />
          </S.SeasonSlot>
        )}
        <S.TabContainer role="group" aria-label="기록 기준">
          <S.TabButton
            type="button"
            $selected={selectedTab === "total"}
            aria-pressed={selectedTab === "total"}
            onClick={() => setSelectedTab("total")}
          >
            전체 기록
          </S.TabButton>
          <S.TabButton
            type="button"
            $selected={selectedTab === "average"}
            aria-pressed={selectedTab === "average"}
            onClick={() => setSelectedTab("average")}
          >
            게임당 평균
          </S.TabButton>
        </S.TabContainer>
      </S.Toolbar>

      {loading && <S.LoadingSpinner>로딩 중...</S.LoadingSpinner>}

      {!loading && error && <S.ErrorMessage>{error}</S.ErrorMessage>}

      {!loading && !error && leaderCategories(rankings).length === 0 && (
        <EmptyState message="이 기간에는 기록이 없습니다." />
      )}

      {!loading && !error && (
        <RankingLeaders
          rankings={rankings}
          tab={selectedTab}
          selectedId={selectedCategory}
          onSelect={setSelectedCategory}
          locked={lockedWindowDays !== null}
        />
      )}
    </S.Container>
  );
}
