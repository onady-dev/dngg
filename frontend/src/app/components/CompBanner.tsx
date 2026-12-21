"use client";

import Link from "next/link";
import { useState } from "react";
import styled from "styled-components";
import { useQuery } from "@tanstack/react-query";
import api from "@/lib/axios";
import { useAuthStore } from "@/app/stores/useAuthStore";
import { useMounted } from "@/app/lib/useMounted";
import { track } from "@/lib/analytics";

// 무료 프로(comp)·계좌이체(transfer) 만료 14일 전부터 띄우는 안내. 둘 다 자동결제가 없다.
// 만료 2주 전 리마인드 메일(서버 크론)과 짝이다 — 메일을 못 본 총무도 앱에서 보게 한다.
const NOTICE_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;
const DISMISS_KEY = "compBannerDismissedOn";

interface Status {
  subscribed: boolean;
  kind?: "paid" | "comp" | "transfer" | null;
  currentPeriodEnd: string | null;
  monetizationStarted?: boolean;
}

const today = () => new Date().toISOString().slice(0, 10);

export default function CompBanner() {
  const mounted = useMounted();
  const { user } = useAuthStore();
  const [dismissed, setDismissed] = useState(
    () =>
      typeof window !== "undefined" &&
      window.localStorage.getItem(DISMISS_KEY) === today(),
  );

  const { data } = useQuery<Status>({
    queryKey: ["subscription", "status"],
    queryFn: async () => (await api.get("/subscription/status")).data,
    enabled: mounted && !!user,
  });

  if (!mounted || !user || dismissed || !data) return null;
  // 유료화 시작 전에는 관리자가 미리 부여한 기간이 있어도 만료 안내를 띄우지 않는다.
  if (
    !data.monetizationStarted ||
    !data.subscribed ||
    (data.kind !== "comp" && data.kind !== "transfer") ||
    !data.currentPeriodEnd
  ) {
    return null;
  }
  const end = new Date(data.currentPeriodEnd);
  const daysLeft = Math.ceil((end.getTime() - Date.now()) / DAY_MS);
  if (daysLeft > NOTICE_DAYS || daysLeft < 0) return null;

  const endText = end.toLocaleDateString("ko-KR", {
    month: "long",
    day: "numeric",
  });

  return (
    <Bar role="status">
      <Text>
        {data.kind === "transfer"
          ? `프로 이용 기간이 ${endText}에 끝나요. 미리 연장해도 남은 기간 뒤에 이어 붙어요.`
          : `무료 프로가 ${endText}에 끝나요. 이후엔 최근 기록만 볼 수 있어요.`}
      </Text>
      <Cta
        href="/subscription"
        onClick={() =>
          track("comp_banner_click", { days_left: daysLeft, kind: data.kind })
        }
      >
        {data.kind === "transfer" ? "연장하기" : "구독하기"}
      </Cta>
      <Close
        type="button"
        aria-label="오늘 하루 닫기"
        onClick={() => {
          window.localStorage.setItem(DISMISS_KEY, today());
          setDismissed(true);
        }}
      >
        ×
      </Close>
    </Bar>
  );
}

const Bar = styled.div`
  position: fixed;
  left: 50%;
  bottom: calc(16px + env(safe-area-inset-bottom));
  transform: translateX(-50%);
  z-index: 999;
  display: flex;
  align-items: center;
  gap: 10px;
  width: min(560px, calc(100% - 24px));
  /* 모바일에서는 오른쪽 아래 채팅 버튼(56px) 자리를 비워 둔다 */
  @media (max-width: 640px) {
    left: 12px;
    transform: none;
    width: calc(100% - 96px);
  }
  padding: 10px 12px 10px 16px;
  border-radius: 14px;
  background: #0f172a;
  color: #fff;
  box-shadow: 0 8px 24px rgba(15, 23, 42, 0.25);
`;

const Text = styled.p`
  flex: 1;
  margin: 0;
  font-size: 13px;
  line-height: 1.4;
`;

const Cta = styled(Link)`
  flex-shrink: 0;
  padding: 6px 12px;
  border-radius: 8px;
  background: #2563eb;
  color: #fff;
  font-size: 13px;
  font-weight: 700;
  text-decoration: none;
`;

const Close = styled.button`
  flex-shrink: 0;
  border: 0;
  background: transparent;
  color: #94a3b8;
  font-size: 20px;
  line-height: 1;
  cursor: pointer;
`;
