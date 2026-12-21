// 어디서든 우측 하단 채팅 문의 창을 열기 위한 이벤트.
// (설정의 문의 버튼, 구독 화면의 문의 버튼, 예전 /inquiry 주소 등)
export const OPEN_CHAT_EVENT = "dngg:open-chat";

export function openChat(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(OPEN_CHAT_EVENT));
}
