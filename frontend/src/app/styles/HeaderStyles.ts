"use client";

import styled from "styled-components";

export const HeaderContainer = styled.header`
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  height: var(--header-height);
  background: rgba(255, 255, 255, 0.8);
  backdrop-filter: blur(10px);
  border-bottom: 1px solid rgba(0, 0, 0, 0.1);
  z-index: 1000;
`;

export const HeaderInner = styled.div`
  max-width: 1200px;
  margin: 0 auto;
  padding: 0 20px;
  height: 100%;
  display: flex;
  justify-content: space-between;
  align-items: center;

  /* 모바일: 1행(로고 + 그룹 선택) / 2행(네비게이션) 두 줄 배치 */
  @media (max-width: 768px) {
    flex-wrap: wrap;
    align-content: center;
    row-gap: 6px;
    padding: 0 12px;
  }
`;

export const LogoNavContainer = styled.div`
  display: flex;
  align-items: center;
  gap: 48px;

  /* 모바일: 로고와 네비게이션을 HeaderInner의 직접 자식처럼 풀어서
     로고는 1행, 네비게이션은 2행으로 내린다 */
  @media (max-width: 768px) {
    display: contents;
  }
`;

export const Logo = styled.div`
  font-size: 24px;
  font-weight: bold;

  a {
    color: #000;
    text-decoration: none;
  }

  @media (max-width: 768px) {
    font-size: 20px;
  }
`;

export const Navigation = styled.nav`
  display: flex;
  gap: 32px;

  a {
    color: #666;
    text-decoration: none;
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 16px;
    transition: color 0.2s;

    &:hover {
      color: #000;
    }

    &[aria-disabled="true"] {
      opacity: 0.55;
    }

    svg {
      width: 20px;
      height: 20px;
      display: none;
    }
  }

  @media (max-width: 768px) {
    order: 3;
    width: 100%;
    justify-content: space-between;
    gap: 0;

    a {
      flex-direction: column;
      gap: 2px;
      font-size: 9px;
      min-width: 34px;

      svg {
        display: block;
        width: 22px;
        height: 22px;
      }
    }
  }
`;

export const GroupContainer = styled.div`
  position: relative;
  display: flex;
  align-items: center;
  gap: 16px;

  @media (max-width: 768px) {
    order: 2;
    margin-left: auto;
    gap: 8px;
    min-width: 0;
  }
`;

export const GroupSelectButton = styled.button`
  width: 184px;
  height: 40px;
  padding: 0 12px 0 14px;
  border-radius: 10px;
  border: 1px solid #d8d8d8;
  background: #fff;
  color: #171717;
  font-size: 14px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  transition:
    border-color 0.2s,
    box-shadow 0.2s;

  &:hover {
    border-color: #aaa;
  }

  &:focus-visible {
    outline: none;
    border-color: #222;
    box-shadow: 0 0 0 3px rgba(0, 0, 0, 0.1);
  }

  @media (max-width: 768px) {
    width: min(180px, 48vw);
    max-width: 190px;
    height: 34px;
    padding: 0 9px 0 11px;
    font-size: 13px;
  }
`;

export const GroupButtonText = styled.span<{ $isPlaceholder: boolean }>`
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: ${({ $isPlaceholder }) => ($isPlaceholder ? "#777" : "#171717")};
  font-weight: ${({ $isPlaceholder }) => ($isPlaceholder ? 400 : 600)};
`;

export const ChevronIcon = styled.svg.attrs({ viewBox: "0 0 24 24" })<{
  $isOpen: boolean;
}>`
  width: 16px;
  height: 16px;
  flex: 0 0 auto;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
  transform: rotate(${({ $isOpen }) => ($isOpen ? "180deg" : "0deg")});
  transition: transform 0.2s;
`;

export const GroupPanel = styled.div`
  position: absolute;
  top: calc(100% + 10px);
  right: 0;
  width: 340px;
  padding: 16px;
  border: 1px solid #e2e2e2;
  border-radius: 14px;
  background: #fff;
  box-shadow: 0 18px 48px rgba(0, 0, 0, 0.16);

  @media (max-width: 768px) {
    width: min(340px, calc(100vw - 24px));
    top: calc(100% + 7px);
  }
`;

export const GroupPanelHeader = styled.div`
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: 12px;
`;

export const GroupPanelTitle = styled.strong`
  color: #171717;
  font-size: 16px;
`;

export const GroupCount = styled.span`
  color: #888;
  font-size: 12px;
`;

export const SearchBox = styled.div`
  height: 40px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 11px;
  border: 1px solid #dedede;
  border-radius: 9px;
  background: #fafafa;

  &:focus-within {
    border-color: #777;
    background: #fff;
    box-shadow: 0 0 0 3px rgba(0, 0, 0, 0.06);
  }
`;

export const SearchIcon = styled.svg.attrs({ viewBox: "0 0 24 24" })`
  width: 17px;
  height: 17px;
  flex: 0 0 auto;
  fill: none;
  stroke: #777;
  stroke-width: 1.8;
  stroke-linecap: round;
`;

export const GroupSearchInput = styled.input`
  width: 100%;
  min-width: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: #171717;
  font: inherit;
  font-size: 14px;

  &::placeholder {
    color: #999;
  }
`;

export const GroupList = styled.div`
  max-height: 292px;
  margin: 10px -4px 0;
  padding: 0 4px;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
`;

export const GroupOption = styled.button<{ $isSelected: boolean }>`
  width: 100%;
  min-height: 42px;
  padding: 9px 10px;
  border: 0;
  border-radius: 8px;
  background: ${({ $isSelected }) => ($isSelected ? "#f0f0f0" : "transparent")};
  color: #222;
  font-size: 14px;
  font-weight: ${({ $isSelected }) => ($isSelected ? 600 : 400)};
  text-align: left;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;

  &:hover,
  &:focus-visible {
    outline: none;
    background: #f4f4f4;
  }

  span {
    min-width: 0;
    overflow-wrap: anywhere;
  }
`;

export const CheckIcon = styled.svg.attrs({ viewBox: "0 0 24 24" })`
  width: 17px;
  height: 17px;
  flex: 0 0 auto;
  fill: none;
  stroke: #111;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
`;

export const NoSearchResult = styled.p`
  margin: 0;
  padding: 28px 12px;
  color: #777;
  font-size: 13px;
  text-align: center;
`;

export const ClearGroupButton = styled.button`
  width: 100%;
  margin-top: 10px;
  padding: 11px 8px 0;
  border: 0;
  border-top: 1px solid #ececec;
  background: transparent;
  color: #777;
  font-size: 13px;
  cursor: pointer;

  &:hover,
  &:focus-visible {
    color: #222;
    outline: none;
  }
`;

export const EmptyStateText = styled.span`
  color: #666;
  font-size: 14px;

  @media (max-width: 768px) {
    font-size: 12px;
  }
`;
