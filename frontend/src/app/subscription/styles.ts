import styled from "styled-components";

export const Container = styled.div`
  max-width: 480px;
  margin: calc(var(--header-height) + 28px) auto 0;
  padding: 0 1rem 3rem;
`;

export const Card = styled.div`
  background: white;
  border: 1px solid var(--border-color);
  border-radius: 0.75rem;
  padding: 1.5rem;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.05);
  margin-bottom: 1rem;
`;

export const Title = styled.h2`
  font-size: 1.25rem;
  font-weight: 700;
  margin-bottom: 1rem;
`;

export const StatusLine = styled.p`
  font-size: 0.95rem;
  color: #374151;
  margin-bottom: 0.5rem;
`;

export const PlanRow = styled.div`
  display: flex;
  gap: 0.75rem;
  margin: 1rem 0;
`;

export const PlanButton = styled.button<{ $active: boolean }>`
  flex: 1;
  padding: 1rem;
  border-radius: 0.5rem;
  border: 2px solid ${(p) => (p.$active ? "var(--accent-color, #2563eb)" : "#e5e7eb")};
  background: ${(p) => (p.$active ? "rgba(37,99,235,0.06)" : "white")};
  font-weight: 600;
  cursor: pointer;
`;

export const PrimaryButton = styled.button`
  width: 100%;
  padding: 0.9rem;
  border-radius: 0.5rem;
  border: none;
  background: var(--accent-color, #2563eb);
  color: white;
  font-weight: 700;
  font-size: 1rem;
  cursor: pointer;
  &:disabled {
    opacity: 0.6;
    cursor: default;
  }
`;

export const SecondaryButton = styled.button`
  width: 100%;
  padding: 0.75rem;
  border-radius: 0.5rem;
  border: 1px solid #d1d5db;
  background: white;
  font-weight: 600;
  cursor: pointer;
  margin-top: 0.5rem;
`;

export const PaymentItem = styled.div`
  display: flex;
  justify-content: space-between;
  padding: 0.6rem 0;
  border-bottom: 1px solid #f3f4f6;
  font-size: 0.9rem;
`;

// ── 계좌이체 ────────────────────────────────────────────

export const Muted = styled.p`
  font-size: 0.85rem;
  color: #6b7280;
  line-height: 1.5;
  margin: 0.25rem 0 0;
`;

export const CodeTag = styled.span`
  display: inline-block;
  padding: 0.15rem 0.5rem;
  border-radius: 6px;
  background: #eff6ff;
  color: #1d4ed8;
  font-weight: 700;
  font-size: 0.85rem;
  letter-spacing: 0.02em;
`;

// 신청 접수 → 입금 확인 중 → 프로 적용 진행 표시
export const Steps = styled.ol`
  display: flex;
  list-style: none;
  padding: 0;
  margin: 1rem 0 1.25rem;
`;

export const Step = styled.li<{ $state: "done" | "current" | "todo" }>`
  flex: 1;
  position: relative;
  text-align: center;
  font-size: 0.78rem;
  font-weight: ${(p) => (p.$state === "todo" ? 500 : 700)};
  color: ${(p) =>
    p.$state === "done" ? "#16a34a" : p.$state === "current" ? "#1d4ed8" : "#9ca3af"};

  &::before {
    content: "${(p) => (p.$state === "done" ? "✓" : "")}";
    display: flex;
    align-items: center;
    justify-content: center;
    width: 1.5rem;
    height: 1.5rem;
    margin: 0 auto 0.35rem;
    border-radius: 999px;
    font-size: 0.8rem;
    color: white;
    background: ${(p) =>
      p.$state === "done" ? "#16a34a" : p.$state === "current" ? "#2563eb" : "#e5e7eb"};
    box-shadow: ${(p) =>
      p.$state === "current" ? "0 0 0 4px rgba(37, 99, 235, 0.15)" : "none"};
    position: relative;
    z-index: 1;
  }

  &:not(:first-child)::after {
    content: "";
    position: absolute;
    top: 0.75rem;
    right: 50%;
    width: 100%;
    height: 2px;
    background: ${(p) => (p.$state === "todo" ? "#e5e7eb" : "#16a34a")};
  }
`;

export const InfoBox = styled.dl`
  margin: 0 0 1rem;
  padding: 0.25rem 1rem;
  border-radius: 0.6rem;
  background: #f9fafb;
  border: 1px solid #f3f4f6;
`;

export const InfoRow = styled.div`
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.7rem 0;
  border-bottom: 1px solid #f3f4f6;
  &:last-child {
    border-bottom: none;
  }
  dt {
    width: 4.5rem;
    flex-shrink: 0;
    font-size: 0.82rem;
    color: #6b7280;
  }
  dd {
    flex: 1;
    margin: 0;
    font-weight: 700;
    font-size: 0.95rem;
    color: #111827;
    word-break: break-all;
  }
`;

export const CopyButton = styled.button`
  flex-shrink: 0;
  padding: 0.3rem 0.6rem;
  border-radius: 6px;
  border: 1px solid #d1d5db;
  background: white;
  font-size: 0.75rem;
  font-weight: 600;
  color: #374151;
  cursor: pointer;
`;

export const Callout = styled.p`
  font-size: 0.85rem;
  line-height: 1.5;
  color: #92400e;
  background: #fffbeb;
  border: 1px solid #fde68a;
  border-radius: 0.5rem;
  padding: 0.65rem 0.8rem;
  margin: 0 0 1rem;
`;

// 결제 전 안심 포인트 목록
export const TrustList = styled.ul`
  list-style: none;
  padding: 0;
  margin: 1rem 0 0;
  li {
    display: flex;
    gap: 0.5rem;
    font-size: 0.85rem;
    line-height: 1.5;
    color: #4b5563;
    padding: 0.2rem 0;
  }
  li::before {
    content: "✓";
    color: #16a34a;
    font-weight: 700;
  }
`;

export const KakaoButton = styled.a`
  display: block;
  width: 100%;
  margin-top: 0.75rem;
  padding: 0.75rem;
  border-radius: 0.5rem;
  background: #fee500;
  color: #191919;
  font-weight: 700;
  text-align: center;
  text-decoration: none;
`;

// 앱 안 채팅 문의 (오픈채팅 링크가 없을 때)
export const ChatButton = styled.button`
  display: block;
  width: 100%;
  margin-top: 0.75rem;
  padding: 0.75rem;
  border: 1px solid var(--border-color, #e5e7eb);
  border-radius: 0.5rem;
  background: white;
  color: #111827;
  font-weight: 700;
  font-size: 0.9375rem;
  cursor: pointer;
`;

export const TextButton = styled.button`
  display: block;
  margin: 0.75rem auto 0;
  border: none;
  background: none;
  color: #6b7280;
  font-size: 0.85rem;
  text-decoration: underline;
  cursor: pointer;
`;
