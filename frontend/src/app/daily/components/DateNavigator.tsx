"use client";

import styled from 'styled-components';

interface Props {
  dates: string[]; // 최신순 정렬 전제
  selectedDate: string;
  onChange: (date: string) => void;
  summary?: string; // 모바일 날짜 줄 오른쪽에 표시
}

const formatDateDisplay = (dateStr: string) =>
  new Date(dateStr).toLocaleDateString('ko-KR', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'short',
  });

// 모바일 한 줄용: 올해 날짜면 연도를 뺀다
const formatShortDate = (dateStr: string) => {
  const date = new Date(dateStr);
  return date.toLocaleDateString('ko-KR', {
    year: date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'short',
  });
};

const DateNavigator = ({ dates, selectedDate, onChange, summary }: Props) => {
  const index = dates.indexOf(selectedDate);
  const hasOlder = index >= 0 && index < dates.length - 1;
  const hasNewer = index > 0;

  return (
    <Nav>
      <ArrowButton
        type="button"
        disabled={!hasOlder}
        onClick={() => onChange(dates[index + 1])}
        aria-label="이전 날짜"
      >
        ◀
      </ArrowButton>
      <DateLabelWrapper>
        <FullDate>{formatDateDisplay(selectedDate)}</FullDate>
        <ShortDate>{formatShortDate(selectedDate)}</ShortDate>
        {/* 라벨 위에 투명 select를 겹쳐 탭하면 네이티브 날짜 목록이 열린다 */}
        <HiddenSelect
          value={selectedDate}
          onChange={(e) => onChange(e.target.value)}
          aria-label="날짜 선택"
        >
          {dates.map((date) => (
            <option key={date} value={date}>
              {formatDateDisplay(date)}
            </option>
          ))}
        </HiddenSelect>
      </DateLabelWrapper>
      <ArrowButton
        type="button"
        disabled={!hasNewer}
        onClick={() => onChange(dates[index - 1])}
        aria-label="다음 날짜"
      >
        ▶
      </ArrowButton>
      {summary && <Summary>{summary}</Summary>}
    </Nav>
  );
};

const Nav = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  width: 100%;

  @media (min-width: 768px) {
    width: auto;
    min-width: 320px;
  }

  @media (max-width: 767px) {
    justify-content: flex-start;
    gap: 0;
    height: 44px;
    padding-right: 12px;
  }
`;

const ArrowButton = styled.button`
  padding: 0.5rem 0.75rem;
  border: 1px solid #e2e8f0;
  border-radius: 0.375rem;
  background: white;
  color: #475569;
  font-size: 0.875rem;
  cursor: pointer;

  &:disabled {
    color: #cbd5e1;
    cursor: default;
  }

  &:not(:disabled):hover {
    border-color: #3b82f6;
    color: #3b82f6;
  }

  @media (max-width: 767px) {
    width: 44px;
    height: 44px;
    padding: 0;
    border: none;
    background: none;
  }
`;

const DateLabelWrapper = styled.div`
  position: relative;
  flex: 1;
  text-align: center;

  @media (max-width: 767px) {
    flex: none;
    line-height: 44px;
  }
`;

const DateLabel = styled.span`
  font-size: 0.9375rem;
  font-weight: 600;
  color: #1e293b;
`;

const FullDate = styled(DateLabel)`
  @media (max-width: 767px) {
    display: none;
  }
`;

const ShortDate = styled(DateLabel)`
  font-size: 1rem;
  font-weight: 700;

  @media (min-width: 768px) {
    display: none;
  }
`;

const Summary = styled.span`
  margin-left: auto;
  font-size: 13px;
  white-space: nowrap;
  color: #475569;

  @media (min-width: 768px) {
    display: none;
  }
`;

const HiddenSelect = styled.select`
  position: absolute;
  inset: 0;
  width: 100%;
  opacity: 0;
  cursor: pointer;
`;

export default DateNavigator;
