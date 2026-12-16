"use client";

import styled from "styled-components";

export const Container = styled.div`
  max-width: 1200px;
  margin: calc(var(--header-height) + 4px) auto 0;
  padding: 1rem;
  min-height: calc(100vh - var(--header-height) - 4px);
  background-color: #fff;

  @media (min-width: 768px) {
    padding: 1.5rem;
  }

  @media (max-width: 640px) {
    padding: 1rem 0.5rem;
  }
`;

export const Toolbar = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-bottom: 16px;

  @media (min-width: 768px) {
    flex-direction: row;
    flex-wrap: wrap;
    align-items: center;
    gap: 16px;
    margin-bottom: 24px;
  }
`;

// 모바일에서는 헤더가 페이지를 알려주므로 스크린리더용으로만 남긴다.
export const PageTitle = styled.h1`
  font-size: 1.5rem;
  font-weight: 600;

  @media (max-width: 767px) {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
`;

// 공용 SeasonSelector의 아래 여백을 툴바 간격(gap)으로 대신한다.
export const SeasonSlot = styled.div`
  & > div {
    margin-bottom: 0;
  }

  @media (min-width: 768px) {
    width: 320px;
  }
`;

export const TabContainer = styled.div`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  padding: 3px;
  border-radius: 10px;
  background: #f1f5f9;

  @media (min-width: 768px) {
    width: 240px;
    margin-left: auto;
  }
`;

export const TabButton = styled.button<{ $selected?: boolean }>`
  height: 34px;
  border-radius: 8px;
  font-size: 14px;
  font-weight: 600;
  background: ${({ $selected }) => ($selected ? "#fff" : "transparent")};
  color: ${({ $selected }) => ($selected ? "#0f172a" : "#475569")};
  box-shadow: ${({ $selected }) =>
    $selected ? "0 1px 2px rgba(15, 23, 42, 0.12)" : "none"};
  cursor: pointer;

  &:focus-visible {
    outline: 2px solid #2563eb;
    outline-offset: 1px;
  }
`;

export const LoadingSpinner = styled.div`
  display: flex;
  justify-content: center;
  align-items: center;
  min-height: 200px;
  color: #64748b;
`;

export const ErrorMessage = styled.div`
  text-align: center;
  padding: 2rem;
  color: #dc2626;
  background-color: #fef2f2;
  border-radius: 0.5rem;
  margin: 1rem 0;
`;
