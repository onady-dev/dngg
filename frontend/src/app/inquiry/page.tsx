"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { openChat } from "@/lib/chatBus";

// 문의·피드백은 우측 하단 채팅으로 통합됐다. 예전 링크·북마크로 들어오면
// 홈으로 보내면서 채팅 창을 연다. (이전 문의 내역은 관리자 화면에 그대로 남아 있다)
export default function InquiryRedirectPage() {
  const router = useRouter();
  useEffect(() => {
    openChat();
    router.replace("/");
  }, [router]);
  return null;
}
