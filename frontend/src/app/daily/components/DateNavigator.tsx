"use client";

import styled from 'styled-components';

interface Props {
  dates: string[]; // 최신순 정렬 전제
  selectedDate: string;
  onChange: (date: string) => void;
  summary?: string; // 날짜 줄 오른쪽 끝에 표시
}

const formatDateDisplay = (dateStr: string) =>
  new Date(dateStr).toLocaleDateString('ko-KR', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'short',
  });

// 날짜 줄용: 올해 날짜면 연도를 뺀다
const formatShortDate = (dateStr: string) => {
  const date = new Date(dateStr);
  return date.toLocaleDateString('ko-KR', {
    year:
      date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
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
      <Pager>
        <ArrowButton
          type="button"
          disabled={!hasOlder}
          onClick={() => onChange(dates[index + 1])}
          aria-label="이전 날짜"
        >
          ◀
        </ArrowButton>
        <DateLabelWrapper>
          <DateLabel>
            {formatShortDate(selectedDate)}
            <Caret aria-hidden="true">▾</Caret>
          </DateLabel>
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
      </Pager>
      {summary && <Summary>{summary}</Summary>}
    </Nav>
  );
};

const Nav = styled.div`
  display: flex;
  align-items: center;
  gap: 1rem;
  flex: 1;
  min-width: 0;

  @media (max-width: 767px) {
    gap: 0;
    width: 100%;
    height: 44px;
    padding-right: 12px;
  }
`;

const Pager = styled.div`
  display: flex;
  align-items: center;

  @media (min-width: 768px) {
    gap: 2px;
    padding: 2px;
    border: 1px solid #e2e8f0;
    border-radius: 10px;
  }
`;

const ArrowButton = styled.button`
  width: 36px;
  height: 36px;
  border-radius: 8px;
  background: none;
  color: #475569;
  font-size: 0.75rem;
  cursor: pointer;

  &:disabled {
    color: #cbd5e1;
    cursor: default;
  }

  &:not(:disabled):hover {
    background: #f1f5f9;
    color: #1d4ed8;
  }

  @media (max-width: 767px) {
    width: 44px;
    height: 44px;
    font-size: 0.875rem;
  }
`;

const DateLabelWrapper = styled.div`
  position: relative;
  padding: 0 8px;
  line-height: 36px;

  @media (max-width: 767px) {
    padding: 0;
    line-height: 44px;
  }
`;

const DateLabel = styled.span`
  font-size: 1rem;
  font-weight: 700;
  color: #0f172a;
`;

const Caret = styled.span`
  margin-left: 4px;
  font-size: 0.75rem;
  color: #64748b;

  @media (max-width: 767px) {
    display: none;
  }
`;

const Summary = styled.span`
  margin-left: auto;
  font-size: 13px;
  white-space: nowrap;
  color: #475569;

  @media (min-width: 768px) {
    font-size: 14px;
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
