"use client";

import Link from "next/link";
import { ReactNode, useEffect, useRef } from "react";
import styled from "styled-components";
import { track } from "@/lib/analytics";

interface Props {
  // GA 계측용 위치 이름 (어느 잠금이 결제 동기가 되는지 본다). 예: "rankings_table"
  placement: string;
  // 잠금 위에 띄울 한 줄 설명
  message?: string;
  // 블러로 보여줄 미리보기. 반드시 샘플 데이터로 그린다 — 무료 응답에는 실제 값이 없다.
  children: ReactNode;
}

// 프로 전용 영역 잠금: 자리를 숨기지 않고 블러 미리보기 위에 배지와 결제 버튼을 띄운다.
export default function ProLock({
  placement,
  message = "프로에서 전체 기록을 볼 수 있어요",
  children,
}: Props) {
  // 미리보기 안의 링크·버튼에 키보드 포커스가 가지 않게 한다.
  // React 18 타입에는 inert 속성이 없어 DOM에 직접 단다.
  const previewRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    previewRef.current?.setAttribute("inert", "");
  }, []);

  return (
    <Wrap>
      <Preview ref={previewRef} aria-hidden="true">
        {children}
      </Preview>
      <Overlay>
        <Badge>PRO</Badge>
        <Message>{message}</Message>
        <Cta
          href="/subscription"
          onClick={() => track("pro_lock_click", { placement })}
        >
          프로 알아보기
        </Cta>
      </Overlay>
    </Wrap>
  );
}

const Wrap = styled.div`
  position: relative;
  border-radius: 16px;
  overflow: hidden;
`;

const Preview = styled.div`
  filter: blur(6px);
  pointer-events: none;
  user-select: none;
  opacity: 0.7;
`;

const Overlay = styled.div`
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 16px;
  text-align: center;
  background: rgba(255, 255, 255, 0.35);
`;

const Badge = styled.span`
  padding: 2px 10px;
  border-radius: 999px;
  background: #0f172a;
  color: #fff;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.08em;
`;

const Message = styled.p`
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  color: #0f172a;
`;

const Cta = styled(Link)`
  padding: 8px 16px;
  border-radius: 10px;
  background: #2563eb;
  color: #fff;
  font-size: 14px;
  font-weight: 700;
  text-decoration: none;
`;
