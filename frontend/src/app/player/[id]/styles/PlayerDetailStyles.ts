"use client";

import styled from "styled-components";

export const Container = styled.div`
  max-width: 1200px;
  margin: 0 auto;
  padding: calc(var(--header-height) + 20px) 1rem 2rem;
  min-height: 100vh;
  background-color: #f8fafc;

  @media (max-width: 640px) {
    padding: calc(var(--header-height) + 4px) 0.5rem 1rem;
  }
`;

/* 선수 전환 콤보박스 */
export const SwitcherWrap = styled.div`
  position: relative;
  flex: 1;
  min-width: 0;

  /* 시안의 드롭다운 표시(▾) — 클릭은 입력창이 받는다 */
  &::after {
    content: "▾";
    position: absolute;
    right: 12px;
    top: 50%;
    transform: translateY(-50%);
    font-size: 12px;
    color: #64748b;
    pointer-events: none;
  }
`;

export const SwitcherInput = styled.input`
  width: 100%;
  height: 44px;
  padding: 0 28px 0 12px;
  font-size: 14px;
  color: #334155;
  background-color: white;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  outline: none;
  text-overflow: ellipsis;

  &::placeholder {
    color: #334155;
  }
  &:focus {
    border-color: #2563eb;
  }
  &:focus::placeholder {
    color: #94a3b8;
  }
`;

export const SwitcherDropdown = styled.ul`
  position: absolute;
  top: calc(100% + 4px);
  left: 0;
  right: 0;
  z-index: 20;
  max-height: 260px;
  overflow-y: auto;
  background-color: white;
  border: 1px solid #e2e8f0;
  border-radius: 0.5rem;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.12);
  padding: 0.25rem;
`;

export const SwitcherItem = styled.li<{ isActive?: boolean }>`
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.5rem 0.625rem;
  font-size: 0.875rem;
  color: #1e293b;
  border-radius: 0.375rem;
  cursor: pointer;
  background-color: ${({ isActive }) => (isActive ? "#eff6ff" : "transparent")};

  &:hover {
    background-color: #eff6ff;
  }

  span.num {
    color: #94a3b8;
    font-size: 0.8125rem;
    font-weight: 600;
  }
`;

export const SwitcherEmpty = styled.li`
  padding: 0.5rem 0.625rem;
  font-size: 0.875rem;
  color: #94a3b8;
`;
