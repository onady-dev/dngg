"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { usePathname } from "next/navigation";
import styled from "styled-components";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import api from "@/lib/axios";
import { useAuthStore } from "@/app/stores/useAuthStore";
import { useMounted } from "@/app/lib/useMounted";
import { showGlobalToast } from "@/lib/toastBus";
import { track } from "@/lib/analytics";
import { OPEN_CHAT_EVENT } from "@/lib/chatBus";

interface ChatMessage {
  id: number;
  sender: "user" | "admin";
  body: string;
  createdAt: string;
}

const MAX_LENGTH = 1000;
const OPEN_POLL_MS = 4000; // 창이 열려 있을 때 새 답변 확인 주기
const CLOSED_POLL_MS = 60000; // 닫혀 있을 때 배지(안 읽은 답변) 확인 주기

// 기록 입력 중에는 화면을 가리면 안 된다. 관리자 화면에는 별도 답장함이 있다.
const HIDDEN_PREFIXES = ["/record", "/admin"];

const timeText = (iso: string) => {
  const d = new Date(iso);
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  const time = d.toLocaleTimeString("ko-KR", {
    hour: "numeric",
    minute: "2-digit",
  });
  return sameDay
    ? time
    : `${d.toLocaleDateString("ko-KR", { month: "numeric", day: "numeric" })} ${time}`;
};

const GUEST_TOKEN_KEY = "dngg.chatGuestToken";
const GUEST_EMAIL_KEY = "dngg.chatGuestEmail";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Thread = { messages: ChatMessage[]; unread: number };

const readStorage = (key: string) => {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
};
const writeStorage = (key: string, value: string | null) => {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    /* 사생활 보호 모드 등 — 이번 방문 동안만 유지된다 */
  }
};

const isNotFound = (e: unknown) =>
  (e as { response?: { status?: number } })?.response?.status === 404;

// 우측 하단 채팅 문의.
//  - 로그인 사용자: 그룹당 대화 하나(서버가 토큰의 groupId로 정한다).
//  - 로그인 전 방문자: 이메일과 첫 메시지로 대화를 만들고, 서버가 준 비밀 토큰을 이 브라우저에 보관한다.
export default function ChatWidget() {
  const mounted = useMounted();
  const pathname = usePathname() ?? "";
  const { user } = useAuthStore();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [guestToken, setGuestToken] = useState<string | null>(null);
  const [guestEmail, setGuestEmail] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setGuestToken(readStorage(GUEST_TOKEN_KEY));
    setGuestEmail(readStorage(GUEST_EMAIL_KEY) ?? "");
  }, []);

  const hiddenRoute = HIDDEN_PREFIXES.some((p) => pathname.startsWith(p));
  // 관리자가 그룹 전환 상태로 보내면 그 그룹의 "사용자 메시지"로 섞인다 — 관리자에겐 숨긴다.
  const mode: "user" | "guest" | null =
    !mounted || hiddenRoute
      ? null
      : user
        ? user.role === "admin"
          ? null
          : "user"
        : "guest";
  const enabled = mode !== null;
  // 방문자가 아직 대화를 시작하지 않았으면 서버에 물어볼 대화가 없다
  const hasThread = mode === "user" || (mode === "guest" && !!guestToken);
  const threadKey = ["chat", mode, mode === "guest" ? guestToken : "me"];

  const forgetGuest = () => {
    writeStorage(GUEST_TOKEN_KEY, null);
    setGuestToken(null);
  };

  // 다른 화면(설정의 문의 버튼 등)에서 openChat()으로 연다
  useEffect(() => {
    const handler = () => setOpen(true);
    window.addEventListener(OPEN_CHAT_EVENT, handler);
    return () => window.removeEventListener(OPEN_CHAT_EVENT, handler);
  }, []);

  // 기록 화면 등으로 이동하면 닫는다
  useEffect(() => {
    if (hiddenRoute) setOpen(false);
  }, [hiddenRoute]);

  // CompBanner와 같은 쿼리 키 — 캐시를 공유해 요청이 늘지 않는다
  const statusQuery = useQuery<{ monetizationStarted?: boolean }>({
    queryKey: ["subscription", "status"],
    queryFn: async () => (await api.get("/subscription/status")).data,
    enabled: mode === "user" && open,
  });

  const unreadQuery = useQuery<{ unread: number }>({
    queryKey: [...threadKey, "unread"],
    queryFn: async () => {
      try {
        return mode === "guest"
          ? (await api.post("/chat/guest/unread", { token: guestToken })).data
          : (await api.get("/chat/unread")).data;
      } catch (e) {
        if (mode === "guest" && isNotFound(e)) forgetGuest();
        throw e;
      }
    },
    enabled: enabled && hasThread && !open,
    refetchInterval: CLOSED_POLL_MS,
    retry: false,
  });

  const messagesQuery = useQuery<Thread>({
    queryKey: [...threadKey, "messages"],
    queryFn: async () => {
      try {
        return mode === "guest"
          ? (await api.post("/chat/guest/list", { token: guestToken })).data
          : (await api.get("/chat/messages")).data;
      } catch (e) {
        if (mode === "guest" && isNotFound(e)) forgetGuest();
        throw e;
      }
    },
    enabled: enabled && hasThread && open,
    refetchInterval: OPEN_POLL_MS,
    refetchIntervalInBackground: false,
  });
  const messages = hasThread ? (messagesQuery.data?.messages ?? []) : [];

  // 열려 있는 동안 새 답변이 오면 읽음 처리 (배지 0으로)
  const serverUnread = messagesQuery.data?.unread ?? 0;
  useEffect(() => {
    if (!open || !enabled || !hasThread || serverUnread === 0) return;
    const req =
      mode === "guest"
        ? api.post("/chat/guest/read", { token: guestToken })
        : api.post("/chat/read");
    req
      .then(() => {
        queryClient.setQueryData([...threadKey, "unread"], { unread: 0 });
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, enabled, hasThread, serverUnread, mode, guestToken, queryClient]);

  // 새 메시지가 오면 맨 아래로
  const lastId = messages[messages.length - 1]?.id;
  useEffect(() => {
    if (!open) return;
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [open, lastId]);

  useEffect(() => {
    if (open) {
      track("chat_open");
      // 모바일에서 키보드가 바로 올라오면 대화 내용이 가려진다 — 데스크톱에서만 포커스
      if (window.matchMedia("(min-width: 641px)").matches) {
        setTimeout(() => inputRef.current?.focus(), 50);
      }
    }
  }, [open]);

  const appendMessage = (key: unknown[], saved: ChatMessage) => {
    queryClient.setQueryData<Thread>([...key, "messages"], (prev) =>
      prev
        ? {
            ...prev,
            messages: prev.messages.some((m) => m.id === saved.id)
              ? prev.messages
              : [...prev.messages, saved],
          }
        : { messages: [saved], unread: 0 },
    );
  };

  const sendMutation = useMutation({
    mutationFn: async (body: string) => {
      if (mode === "user") {
        return {
          token: null,
          message: (await api.post("/chat/messages", { body }))
            .data as ChatMessage,
        };
      }
      if (guestToken) {
        return {
          token: guestToken,
          message: (
            await api.post("/chat/guest/send", { token: guestToken, body })
          ).data as ChatMessage,
        };
      }
      // 방문자의 첫 메시지 — 대화를 만들고 토큰을 받는다
      const email = guestEmail.trim();
      const res = (await api.post("/chat/guest/start", { email, body }))
        .data as {
        token: string;
        message: ChatMessage;
      };
      writeStorage(GUEST_TOKEN_KEY, res.token);
      writeStorage(GUEST_EMAIL_KEY, email);
      return res;
    },
    onSuccess: ({ token, message }) => {
      if (mode === "guest" && token && token !== guestToken) {
        setGuestToken(token);
        appendMessage(["chat", "guest", token], message);
        track("chat_guest_start");
      } else {
        appendMessage(threadKey, message);
      }
      track("chat_send");
    },
    onError: (e: any, body) => {
      setDraft(body); // 보내지 못한 내용을 되돌려 준다
      if (mode === "guest" && isNotFound(e)) {
        forgetGuest();
        showGlobalToast(
          "대화가 만료됐어요. 이메일을 확인하고 다시 보내 주세요.",
          "error",
        );
        return;
      }
      const msg = e?.response?.data?.message;
      showGlobalToast(
        (Array.isArray(msg) ? msg[0] : msg) ??
          "보내지 못했어요. 잠시 후 다시 시도해 주세요.",
        "error",
      );
    },
  });

  const needsEmail = mode === "guest" && !guestToken;
  const emailValid = EMAIL_RE.test(guestEmail.trim());

  const send = () => {
    const body = draft.trim();
    if (!body || sendMutation.isPending) return;
    if (needsEmail && !emailValid) {
      showGlobalToast("답변 받을 이메일을 정확히 입력해 주세요.", "error");
      return;
    }
    setDraft("");
    sendMutation.mutate(body);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // 한글 조합 중 Enter는 글자 확정이라 보내지 않는다. Shift+Enter는 줄바꿈.
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send();
    }
  };

  if (!enabled) return null;

  const unread = open || !hasThread ? 0 : (unreadQuery.data?.unread ?? 0);
  // 유료화 시작 전에는 결제 경로를 일절 노출하지 않는다 — 구독·입금 언급도 뺀다
  const greeting =
    mode === "guest"
      ? "안녕하세요! 가입·로그인, 사용법 등 무엇이든 남겨 주세요. 운영자가 직접 답변드려요."
      : statusQuery.data?.monetizationStarted
        ? "안녕하세요! 사용법, 기록 오류, 구독·입금 등 무엇이든 남겨 주세요. 운영자가 직접 답변드려요."
        : "안녕하세요! 사용법, 기록 오류 등 무엇이든 남겨 주세요. 운영자가 직접 답변드려요.";

  return (
    <>
      {open && (
        <Panel role="dialog" aria-label="채팅 문의">
          <PanelHeader>
            <div>
              <strong>dn.gg 문의</strong>
              <small>
                보통 몇 시간 안에 답변드려요 · 답변은 메일로도 알려드려요
              </small>
            </div>
            <CloseButton
              type="button"
              aria-label="닫기"
              onClick={() => setOpen(false)}
            >
              ×
            </CloseButton>
          </PanelHeader>

          <MessageList ref={listRef}>
            <Bubble $mine={false}>{greeting}</Bubble>
            {hasThread &&
              messagesQuery.isError &&
              !isNotFound(messagesQuery.error) && (
                <Notice>
                  대화를 불러오지 못했어요.{" "}
                  <button
                    type="button"
                    onClick={() => void messagesQuery.refetch()}
                  >
                    다시 시도
                  </button>
                </Notice>
              )}
            {messages.map((m) => (
              <Row key={m.id} $mine={m.sender === "user"}>
                <Bubble $mine={m.sender === "user"}>{m.body}</Bubble>
                <Time>{timeText(m.createdAt)}</Time>
              </Row>
            ))}
            {sendMutation.isPending && (
              <Row $mine>
                <Bubble $mine $pending>
                  {sendMutation.variables}
                </Bubble>
              </Row>
            )}
            {mode === "guest" && guestToken && (
              <Notice>
                답변은 {guestEmail || "입력하신 이메일"}로도 보내드려요. 이
                브라우저에서 다시 열면 대화를 이어 볼 수 있어요.
              </Notice>
            )}
          </MessageList>

          {needsEmail && (
            <EmailRow>
              <input
                type="email"
                inputMode="email"
                autoComplete="email"
                maxLength={254}
                placeholder="답변 받을 이메일"
                value={guestEmail}
                onChange={(e) => setGuestEmail(e.target.value)}
              />
              <small>이메일은 이 문의에 답변드리는 데만 써요.</small>
            </EmailRow>
          )}

          <Composer>
            <textarea
              ref={inputRef}
              rows={1}
              maxLength={MAX_LENGTH}
              placeholder="메시지를 입력하세요"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={onKeyDown}
            />
            <SendButton
              type="button"
              onClick={send}
              disabled={
                !draft.trim() ||
                sendMutation.isPending ||
                (needsEmail && !emailValid)
              }
            >
              보내기
            </SendButton>
          </Composer>
        </Panel>
      )}

      <Fab
        type="button"
        aria-label={open ? "채팅 닫기" : "채팅으로 문의하기"}
        $open={open}
        onClick={() => setOpen((v) => !v)}
      >
        {open ? (
          <span aria-hidden="true">×</span>
        ) : (
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path
              d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4.2 3.4A.5.5 0 0 1 5 19v-3h-.5A.5.5 0 0 1 4 15.5z"
              fill="currentColor"
            />
          </svg>
        )}
        {unread > 0 && <Badge>{unread > 9 ? "9+" : unread}</Badge>}
      </Fab>
    </>
  );
}

const EmailRow = styled.div`
  padding: 10px 12px 0;
  border-top: 1px solid #e5e7eb;
  background: #fff;

  input {
    width: 100%;
    height: 40px;
    padding: 0 12px;
    border: 1px solid #d1d5db;
    border-radius: 10px;
    font-size: 16px; /* iOS 입력 시 확대 방지 */
    font-family: inherit;
  }
  small {
    display: block;
    margin-top: 4px;
    font-size: 11px;
    color: #6b7280;
  }
`;

// 설치 안내 배너(--install-banner-h)와 iOS 홈 인디케이터를 비켜 선다.
const BOTTOM =
  "calc(16px + var(--install-banner-h, 0px) + env(safe-area-inset-bottom))";

const Fab = styled.button<{ $open: boolean }>`
  position: fixed;
  right: 16px;
  bottom: ${BOTTOM};
  z-index: 998;
  width: 56px;
  height: 56px;
  border: 0;
  border-radius: 999px;
  background: ${(p) => (p.$open ? "#374151" : "var(--primary-color, #007aff)")};
  color: #fff;
  font-size: 28px;
  line-height: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 6px 20px rgba(15, 23, 42, 0.25);
  cursor: pointer;

  svg {
    width: 26px;
    height: 26px;
  }

  @media (max-width: 640px) {
    display: ${(p) => (p.$open ? "none" : "flex")};
  }
`;

const Badge = styled.span`
  position: absolute;
  top: -2px;
  right: -2px;
  min-width: 20px;
  height: 20px;
  padding: 0 5px;
  border-radius: 999px;
  background: #ef4444;
  color: #fff;
  font-size: 11px;
  font-weight: 700;
  line-height: 20px;
  border: 2px solid #fff;
`;

const Panel = styled.div`
  position: fixed;
  right: 16px;
  bottom: calc(${BOTTOM} + 68px);
  z-index: 998;
  width: 360px;
  height: min(560px, calc(100vh - 140px));
  display: flex;
  flex-direction: column;
  background: #fff;
  border-radius: 16px;
  box-shadow: 0 12px 40px rgba(15, 23, 42, 0.25);
  overflow: hidden;

  @media (max-width: 640px) {
    inset: 0;
    width: auto;
    height: auto;
    border-radius: 0;
    z-index: 1001;
  }
`;

const PanelHeader = styled.div`
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
  padding: 14px 16px;
  padding-top: calc(14px + env(safe-area-inset-top));
  background: var(--primary-color, #007aff);
  color: #fff;

  strong {
    display: block;
    font-size: 15px;
  }
  small {
    display: block;
    margin-top: 2px;
    font-size: 12px;
    opacity: 0.85;
  }
`;

const CloseButton = styled.button`
  border: 0;
  background: transparent;
  color: #fff;
  font-size: 24px;
  line-height: 1;
  cursor: pointer;
`;

const MessageList = styled.div`
  flex: 1;
  overflow-y: auto;
  padding: 14px 12px;
  background: #f5f6f8;
  display: flex;
  flex-direction: column;
  gap: 8px;
`;

const Row = styled.div<{ $mine: boolean }>`
  display: flex;
  flex-direction: column;
  align-items: ${(p) => (p.$mine ? "flex-end" : "flex-start")};
`;

const Bubble = styled.div<{ $mine: boolean; $pending?: boolean }>`
  max-width: 80%;
  padding: 9px 12px;
  border-radius: 14px;
  border-bottom-${(p) => (p.$mine ? "right" : "left")}-radius: 4px;
  background: ${(p) => (p.$mine ? "var(--primary-color, #007aff)" : "#fff")};
  color: ${(p) => (p.$mine ? "#fff" : "#111827")};
  font-size: 14px;
  line-height: 1.45;
  white-space: pre-wrap;
  word-break: break-word;
  box-shadow: ${(p) => (p.$mine ? "none" : "0 1px 2px rgba(0,0,0,0.06)")};
  opacity: ${(p) => (p.$pending ? 0.6 : 1)};
  align-self: ${(p) => (p.$mine ? "flex-end" : "flex-start")};
`;

const Time = styled.span`
  margin-top: 2px;
  font-size: 11px;
  color: #9ca3af;
`;

const Notice = styled.p`
  font-size: 12px;
  color: #6b7280;
  text-align: center;
  button {
    border: 0;
    background: none;
    color: var(--primary-color, #007aff);
    text-decoration: underline;
    cursor: pointer;
  }
`;

const Composer = styled.div`
  display: flex;
  align-items: flex-end;
  gap: 8px;
  padding: 10px 12px;
  padding-bottom: calc(10px + env(safe-area-inset-bottom));
  border-top: 1px solid #e5e7eb;
  background: #fff;

  textarea {
    flex: 1;
    resize: none;
    max-height: 120px;
    min-height: 40px;
    padding: 9px 12px;
    border: 1px solid #d1d5db;
    border-radius: 10px;
    font-size: 16px; /* iOS 입력 시 확대 방지 */
    line-height: 1.35;
    font-family: inherit;
    field-sizing: content;
  }
`;

const SendButton = styled.button`
  flex-shrink: 0;
  height: 40px;
  padding: 0 14px;
  border: 0;
  border-radius: 10px;
  background: var(--primary-color, #007aff);
  color: #fff;
  font-weight: 700;
  font-size: 14px;
  cursor: pointer;
  &:disabled {
    opacity: 0.5;
    cursor: default;
  }
`;
