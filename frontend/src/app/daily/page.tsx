"use client";

import { useEffect, useMemo, useState } from 'react';
import styled from 'styled-components';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/axios';
import { useGroupStore } from '@/app/stores/groupStore';
import NoGroupSelected from '@/app/components/NoGroupSelected';
import { useMounted } from '@/app/lib/useMounted';
import DateNavigator from './components/DateNavigator';
import GameSummaryCards from './components/GameSummaryCards';
import RecordsTable from './components/RecordsTable';
import MobileBoxScore from './components/MobileBoxScore';
import StatLeaders from './components/StatLeaders';
import SectionError from './components/SectionError';
import { GameSummary, LogItemDef, PlayerRecord } from './types';
import { buildStats } from './stats';
import Link from 'next/link';
import { useAuthStore } from '@/app/stores/useAuthStore';

const DailyPage = () => {
  const [selectedDate, setSelectedDate] = useState<string>('');
  const { selectedGroup } = useGroupStore();
  const mounted = useMounted();

  const datesQuery = useQuery<string[]>({
    queryKey: ['daily-dates', selectedGroup],
    queryFn: async () =>
      (await api.get(`/log/daily/dates?groupId=${selectedGroup}`)).data,
    enabled: mounted && !!selectedGroup,
  });

  const dates = datesQuery.data ?? [];

  // 무료 플랜 안내: 날짜 목록은 서버가 이미 최근 기간으로 잘라 준다(응답이 배열이라 플래그가
  // 없다). 안내는 내 그룹을 볼 때만 내 구독 상태로 띄운다 — 다른 그룹 화면에서는 판정할 수 없다.
  const { user } = useAuthStore();
  const ownGroup = !!user && user.groupId === selectedGroup;
  const planQuery = useQuery<{ tier?: 'pro' | 'free'; windowDays?: number }>({
    queryKey: ['subscription', 'status'],
    queryFn: async () => (await api.get('/subscription/status')).data,
    enabled: mounted && ownGroup,
  });
  const freeWindowDays =
    ownGroup && planQuery.data?.tier === 'free'
      ? (planQuery.data.windowDays ?? 30)
      : null;

  // 날짜 목록 로드 후(또는 그룹 변경으로 목록이 바뀐 후) 최신 날짜를 기본 선택
  useEffect(() => {
    if (dates.length > 0 && !dates.includes(selectedDate)) {
      setSelectedDate(dates[0]);
    }
  }, [dates, selectedDate]);

  const gamesQuery = useQuery<GameSummary[]>({
    queryKey: ['daily-games', selectedGroup, selectedDate],
    queryFn: async () =>
      (
        await api.get(
          `/log/daily/games?date=${selectedDate}&groupId=${selectedGroup}`,
        )
      ).data,
    enabled: mounted && !!selectedGroup && !!selectedDate,
  });

  const recordsQuery = useQuery<PlayerRecord[]>({
    queryKey: ['daily-records', selectedGroup, selectedDate],
    queryFn: async () =>
      (
        await api.get(
          `/log/daily?date=${selectedDate}&groupId=${selectedGroup}`,
        )
      ).data,
    enabled: mounted && !!selectedGroup && !!selectedDate,
  });

  const logitemsQuery = useQuery<LogItemDef[]>({
    queryKey: ['logitems', selectedGroup],
    queryFn: async () =>
      (await api.get(`/logitem?groupId=${selectedGroup}`)).data,
    enabled: mounted && !!selectedGroup,
  });

  const stats = useMemo(
    () => buildStats(logitemsQuery.data ?? []),
    [logitemsQuery.data],
  );

  if (!mounted) return null;

  if (!selectedGroup) {
    return <NoGroupSelected />;
  }

  if (datesQuery.isLoading) {
    return (
      <LoadingContainer>
        <LoadingSpinner />
      </LoadingContainer>
    );
  }

  if (datesQuery.isError) {
    return (
      <Container>
        <Title>일일 기록</Title>
        <SectionError
          message="날짜 목록을 불러오는데 실패했습니다."
          onRetry={() => datesQuery.refetch()}
        />
      </Container>
    );
  }

  if (dates.length === 0) {
    return (
      <Container>
        <Title>일일 기록</Title>
        <EmptyContainer>
          <EmptyText>기록된 게임이 없습니다.</EmptyText>
        </EmptyContainer>
      </Container>
    );
  }

  const records = recordsQuery.data ?? [];
  const recordsLoading = recordsQuery.isLoading || logitemsQuery.isLoading;
  const hasRecords = !recordsLoading && records.length > 0;
  const summary =
    gamesQuery.data && recordsQuery.data
      ? `${gamesQuery.data.length}경기 · ${records.length}명`
      : undefined;

  return (
    <Container $compact>
      <Header>
        <PageTitle>일일 기록</PageTitle>
        {selectedDate && dates.includes(selectedDate) && (
          <DateNavigator
            dates={dates}
            selectedDate={selectedDate}
            onChange={setSelectedDate}
            summary={summary}
          />
        )}
      </Header>

      {gamesQuery.isError ? (
        <SectionError
          message="경기 요약을 불러오는데 실패했습니다."
          onRetry={() => gamesQuery.refetch()}
        />
      ) : (
        <GameSummaryCards
          games={gamesQuery.data ?? []}
          loading={gamesQuery.isLoading}
        />
      )}

      {recordsQuery.isError ? (
        <SectionError
          message="선수 기록을 불러오는데 실패했습니다."
          onRetry={() => recordsQuery.refetch()}
        />
      ) : logitemsQuery.isError ? (
        <SectionError
          message="기록 항목을 불러오는데 실패했습니다."
          onRetry={() => logitemsQuery.refetch()}
        />
      ) : (
        <Body>
          <Main>
            {/* 모바일은 기록이 있을 때만 압축 표로 바꾸고, 로딩·빈 상태는 공용 표가 맡는다 */}
            <TableArea $desktopOnly={hasRecords}>
              <RecordsTable
                records={records}
                stats={stats}
                loading={recordsLoading}
              />
            </TableArea>
            {hasRecords && (
              <MobileOnly>
                <MobileBoxScore records={records} stats={stats} />
              </MobileOnly>
            )}
          </Main>
          {hasRecords && (
            <Aside>
              <StatLeaders records={records} stats={stats} />
            </Aside>
          )}
        </Body>
      )}

      {freeWindowDays && (
        <WindowNotice>
          최근 {freeWindowDays}일 기록만 보여요. 지난 기록은{' '}
          <Link href="/subscription">프로</Link>에서 볼 수 있어요.
        </WindowNotice>
      )}
    </Container>
  );
};

const Container = styled.div<{ $compact?: boolean }>`
  max-width: 1200px;
  margin: 0 auto;
  padding: 1.5rem;
  margin-top: calc(var(--header-height) + 4px);

  @media (max-width: 767px) {
    ${({ $compact }) =>
      $compact && 'padding: 0; margin-top: var(--header-height);'}
  }
`;

const Header = styled.div`
  display: flex;
  flex-direction: column;
  gap: 0.75rem;

  @media (min-width: 768px) {
    margin-bottom: 1.25rem;
    position: sticky;
    top: 0;
    z-index: 10;
    background: white;
    flex-direction: row;
    align-items: center;
    gap: 1rem;
    padding: 0.5rem 0;
  }
`;

const Title = styled.h1`
  font-size: 1.5rem;
  font-weight: 600;
`;

// 모바일에서는 날짜 줄이 제목을 대신한다. 스크린리더용으로만 남긴다.
const PageTitle = styled(Title)`
  @media (max-width: 767px) {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
`;

// 넓은 화면은 표 옆에 부문별 톱3를 두고, 그보다 좁으면 표 아래로 쌓는다.
const Body = styled.div`
  @media (min-width: 1024px) {
    display: flex;
    align-items: flex-start;
    gap: 24px;
  }
`;

const Main = styled.div`
  flex: 1;
  min-width: 0;
`;

const Aside = styled.aside`
  @media (min-width: 768px) {
    margin-top: 32px;
  }

  @media (min-width: 1024px) {
    flex: 0 0 340px;
    margin-top: 0;
  }
`;

const TableArea = styled.div<{ $desktopOnly: boolean }>`
  @media (max-width: 767px) {
    ${({ $desktopOnly }) => $desktopOnly && 'display: none;'}
  }
`;

const MobileOnly = styled.div`
  @media (min-width: 768px) {
    display: none;
  }
`;

const EmptyContainer = styled.div`
  padding: 3rem 0;
  text-align: center;
`;

const EmptyText = styled.p`
  font-size: 1rem;
  color: #64748b;
`;

const LoadingContainer = styled.div`
  display: flex;
  justify-content: center;
  align-items: center;
  padding: 3rem 0;
`;

const LoadingSpinner = styled.div`
  width: 2.5rem;
  height: 2.5rem;
  border: 4px solid rgba(59, 130, 246, 0.1);
  border-left-color: #3b82f6;
  border-radius: 50%;
  animation: spin 1s linear infinite;

  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
`;

export default DailyPage;

const WindowNotice = styled.p`
  margin: 16px 4px 0;
  font-size: 13px;
  color: #64748b;

  a {
    color: #2563eb;
    font-weight: 600;
  }
`;
