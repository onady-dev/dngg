import styled from "styled-components";

export const Container = styled.div`
  max-width: 720px;
  margin: 0 auto;
  padding: 1.5rem 1rem 3rem;
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
`;

export const Title = styled.h1`
  font-size: 1.25rem;
  font-weight: 700;
`;

export const Card = styled.section`
  background: #fff;
  border: 1px solid #e5e7eb;
  border-radius: 12px;
  padding: 1.25rem;
`;

export const CardTitle = styled.h2`
  font-size: 1rem;
  font-weight: 600;
  margin-bottom: 0.75rem;
`;

export const StatusLine = styled.p`
  font-size: 0.9rem;
  color: #4b5563;
  margin-bottom: 0.75rem;
`;

export const DangerButton = styled.button`
  background: #dc2626;
  color: #fff;
  border: none;
  border-radius: 8px;
  padding: 0.6rem 1rem;
  font-weight: 600;
  cursor: pointer;
  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
`;

export const Table = styled.table`
  width: 100%;
  border-collapse: collapse;
  font-size: 0.85rem;
  th,
  td {
    text-align: left;
    padding: 0.5rem 0.4rem;
    border-bottom: 1px solid #f3f4f6;
    white-space: nowrap;
  }
  th {
    color: #6b7280;
    font-weight: 600;
  }
`;

export const TableWrap = styled.div`
  overflow-x: auto;
`;

export const Badge = styled.span<{ $tone: "ok" | "warn" | "muted" }>`
  display: inline-block;
  padding: 0.1rem 0.5rem;
  border-radius: 999px;
  font-size: 0.75rem;
  font-weight: 600;
  background: ${({ $tone }) =>
    $tone === "ok" ? "#dcfce7" : $tone === "warn" ? "#fee2e2" : "#f3f4f6"};
  color: ${({ $tone }) =>
    $tone === "ok" ? "#166534" : $tone === "warn" ? "#991b1b" : "#6b7280"};
`;

export const SmallButton = styled.button`
  background: #f3f4f6;
  color: #374151;
  border: 1px solid #d1d5db;
  border-radius: 6px;
  padding: 0.25rem 0.6rem;
  font-size: 0.75rem;
  font-weight: 600;
  cursor: pointer;
  &:hover {
    background: #e5e7eb;
  }
`;

// 문의 카드 — 답변 인라인 영역
// Table의 td에 white-space: nowrap이 걸려 있어 긴 텍스트용으로 따로 푼다.
export const WrapCell = styled.td`
  white-space: normal;
`;

export const Ellipsis = styled.span`
  display: inline-block;
  max-width: 18rem;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  vertical-align: bottom;
`;

export const AnswerBox = styled.div`
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  padding: 0.75rem 0.4rem;
  background: #f9fafb;
`;

export const AnswerArea = styled.textarea`
  width: 100%;
  min-height: 5.5rem;
  padding: 0.5rem;
  border: 1px solid #d1d5db;
  border-radius: 6px;
  font-size: 0.85rem;
  font-family: inherit;
  line-height: 1.5;
  resize: vertical;
`;

export const PrimaryButton = styled.button`
  align-self: flex-start;
  background: #2563eb;
  color: #fff;
  border: none;
  border-radius: 6px;
  padding: 0.4rem 0.9rem;
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
  &:hover {
    background: #1d4ed8;
  }
  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
`;

// 문의 목록 페이지네이션 — 테이블 아래 전체 폭 "더 보기"
export const MoreButton = styled.button`
  width: 100%;
  margin-top: 0.75rem;
  background: #f3f4f6;
  color: #374151;
  border: 1px solid #d1d5db;
  border-radius: 6px;
  padding: 0.5rem;
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
  &:hover:not(:disabled) {
    background: #e5e7eb;
  }
  &:disabled {
    opacity: 0.6;
    cursor: default;
  }
`;

// 조회 실패 표시 — "데이터 없음"(회색 StatusLine)과 시각적으로 구분한다.
export const ErrorLine = styled.p`
  font-size: 0.9rem;
  color: #b91c1c;
  margin-bottom: 0.75rem;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
`;

// ── 결제 관리 폼 ────────────────────────────────────────

export const FormRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  margin: 0.5rem 0;
  font-size: 0.85rem;
  label {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    color: #4b5563;
  }
`;

export const Input = styled.input`
  border: 1px solid #d1d5db;
  border-radius: 6px;
  padding: 0.3rem 0.5rem;
  font-size: 0.85rem;
  min-width: 0;
`;

export const Select = styled.select`
  border: 1px solid #d1d5db;
  border-radius: 6px;
  padding: 0.3rem 0.4rem;
  font-size: 0.85rem;
  background: #fff;
`;

// 표 아래로 펼쳐지는 상세 패널 (그룹 결제 상세·환불 폼)
export const Panel = styled.div`
  margin: 0.5rem 0 0.75rem;
  padding: 0.9rem 1rem;
  border-radius: 10px;
  background: #f9fafb;
  border: 1px solid #e5e7eb;
  font-size: 0.85rem;
`;

export const PanelTitle = styled.h3`
  font-size: 0.85rem;
  font-weight: 700;
  margin: 0.9rem 0 0.4rem;
  &:first-child {
    margin-top: 0;
  }
`;

export const StatGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
  gap: 0.5rem;
  margin-bottom: 0.75rem;
`;

export const Stat = styled.div`
  padding: 0.6rem 0.75rem;
  border-radius: 8px;
  background: #f9fafb;
  border: 1px solid #f3f4f6;
  span {
    display: block;
    font-size: 0.75rem;
    color: #6b7280;
  }
  strong {
    font-size: 1.05rem;
  }
`;

export const Hint = styled.p`
  font-size: 0.78rem;
  color: #6b7280;
  margin: 0.25rem 0;
`;
