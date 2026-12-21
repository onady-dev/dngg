"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import styled from "styled-components";
import { api } from "@/lib/axios";
import { useToast } from "@/app/components/ui/Toast";
import * as S from "./styles";
import { CardFallback } from "./CardFallback";
import { dateTimeText, errorMessage } from "./billing";

interface ChatMessage {
  id: number;
  sender: "user" | "admin";
  body: string;
  createdAt: string;
}

interface ChatThread {
  kind: "group" | "guest";
  groupId: number | null;
  guestKey: string | null;
  // 그룹 이름 또는 로그인 전 방문자의 이메일
  title: string;
  lastMessage: ChatMessage | null;
  unread: number;
}

const LIST_POLL_MS = 15000;
const THREAD_POLL_MS = 4000;

// 채팅 문의 답장함. 새 문의는 운영자 메일로도 알림이 간다(10분 단위로 묶음).
export function ChatCard() {
  const [openKey, setOpenKey] = useState<string | null>(null);

  const threadsQuery = useQuery<{ threads: ChatThread[]; unread: number }>({
    queryKey: ["admin", "chats"],
    queryFn: async () => (await api.get("/admin/chats")).data,
    refetchInterval: LIST_POLL_MS,
  });
  const threads = threadsQuery.data?.threads ?? [];
  const unread = threadsQuery.data?.unread ?? 0;

  return (
    <S.Card>
      <S.CardTitle>
        채팅 문의{unread > 0 ? ` · 새 메시지 ${unread}` : ""}
      </S.CardTitle>
      {threadsQuery.isPending || threadsQuery.isError ? (
        <CardFallback
          isPending={threadsQuery.isPending}
          onRetry={() => void threadsQuery.refetch()}
        />
      ) : threads.length === 0 ? (
        <S.StatusLine>아직 채팅 문의가 없습니다.</S.StatusLine>
      ) : (
        <ThreadList>
          {threads.map((t) => {
            const key = threadKeyOf(t);
            return (
              <li key={key}>
                <ThreadButton
                  type="button"
                  $active={openKey === key}
                  onClick={() =>
                    setOpenKey((cur) => (cur === key ? null : key))
                  }
                >
                  <span>
                    <strong>{t.title}</strong>
                    {t.kind === "guest" && <GuestTag>비회원</GuestTag>}
                    {t.unread > 0 && <UnreadDot>{t.unread}</UnreadDot>}
                  </span>
                  <Preview>
                    {t.lastMessage
                      ? `${t.lastMessage.sender === "admin" ? "나: " : ""}${t.lastMessage.body}`
                      : ""}
                  </Preview>
                  <small>
                    {t.lastMessage ? dateTimeText(t.lastMessage.createdAt) : ""}
                  </small>
                </ThreadButton>
                {openKey === key && <Thread thread={t} />}
              </li>
            );
          })}
        </ThreadList>
      )}
    </S.Card>
  );
}

// 대화 식별자 → API 경로 (방문자는 토큰 해시 guestKey로 찾는다)
const threadKeyOf = (t: ChatThread) =>
  t.kind === "guest" ? `guest:${t.guestKey}` : `group:${t.groupId}`;
const threadPath = (t: ChatThread) =>
  t.kind === "guest"
    ? `/admin/chats/guest/${t.guestKey}/messages`
    : `/admin/chats/${t.groupId}/messages`;

function Thread({ thread }: { thread: ChatThread }) {
  const path = threadPath(thread);
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [draft, setDraft] = useState("");
  const listRef = useRef<HTMLDivElement>(null);

  // 열어서 보는 동안 사용자 메시지는 서버에서 읽음 처리된다
  const query = useQuery<{ title: string; messages: ChatMessage[] }>({
    queryKey: ["admin", "chats", threadKeyOf(thread)],
    queryFn: async () => (await api.get(path)).data,
    refetchInterval: THREAD_POLL_MS,
  });
  const messages = query.data?.messages ?? [];
  const lastId = messages[messages.length - 1]?.id;

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lastId]);

  // 대화를 열면 목록의 안 읽음 표시도 갱신
  useEffect(() => {
    if (query.isSuccess) {
      void queryClient.invalidateQueries({
        queryKey: ["admin", "chats"],
        exact: true,
      });
    }
  }, [query.isSuccess, lastId, queryClient]);

  const reply = useMutation({
    mutationFn: async (body: string) =>
      (await api.post(path, { body })).data as ChatMessage,
    onSuccess: () => {
      setDraft("");
      void queryClient.invalidateQueries({ queryKey: ["admin", "chats"] });
    },
    onError: (e) =>
      showToast(errorMessage(e, "답장을 보내지 못했습니다."), "error"),
  });

  const send = () => {
    const body = draft.trim();
    if (body && !reply.isPending) reply.mutate(body);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send();
    }
  };

  return (
    <ThreadBox>
      {query.isPending || query.isError ? (
        <CardFallback
          isPending={query.isPending}
          onRetry={() => void query.refetch()}
        />
      ) : (
        <Messages ref={listRef}>
          {messages.map((m) => (
            <MessageRow key={m.id} $mine={m.sender === "admin"}>
              <Bubble $mine={m.sender === "admin"}>{m.body}</Bubble>
              <small>{dateTimeText(m.createdAt)}</small>
            </MessageRow>
          ))}
        </Messages>
      )}
      <S.AnswerArea
        rows={3}
        maxLength={1000}
        placeholder="답장 (Enter 보내기 · Shift+Enter 줄바꿈). 사용자가 5분 넘게 자리를 비웠으면 메일로도 전달됩니다."
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={onKeyDown}
      />
      <S.PrimaryButton
        type="button"
        onClick={send}
        disabled={!draft.trim() || reply.isPending}
      >
        {reply.isPending ? "보내는 중…" : "답장 보내기"}
      </S.PrimaryButton>
    </ThreadBox>
  );
}

const ThreadList = styled.ul`
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
`;

const ThreadButton = styled.button<{ $active: boolean }>`
  width: 100%;
  display: grid;
  grid-template-columns: minmax(120px, 180px) 1fr auto;
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
  border: 1px solid ${(p) => (p.$active ? "var(--primary-color)" : "#e5e7eb")};
  border-radius: 8px;
  background: ${(p) => (p.$active ? "#eff6ff" : "white")};
  text-align: left;
  cursor: pointer;
  font-size: 14px;

  small {
    color: #9ca3af;
    white-space: nowrap;
  }

  @media (max-width: 640px) {
    grid-template-columns: 1fr auto;
    small {
      display: none;
    }
  }
`;

const Preview = styled.span`
  color: #6b7280;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const GuestTag = styled.span`
  display: inline-block;
  margin-left: 6px;
  padding: 0 6px;
  border-radius: 4px;
  background: #f3f4f6;
  color: #6b7280;
  font-size: 11px;
  line-height: 18px;
`;

const UnreadDot = styled.span`
  display: inline-block;
  margin-left: 6px;
  min-width: 18px;
  padding: 0 5px;
  border-radius: 999px;
  background: #ef4444;
  color: white;
  font-size: 11px;
  font-weight: 700;
  line-height: 18px;
  text-align: center;
`;

const ThreadBox = styled.div`
  margin: 6px 0 10px;
  padding: 12px;
  border: 1px solid #e5e7eb;
  border-radius: 8px;
  background: #fafafa;
`;

const Messages = styled.div`
  max-height: 360px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 10px;
`;

const MessageRow = styled.div<{ $mine: boolean }>`
  display: flex;
  flex-direction: column;
  align-items: ${(p) => (p.$mine ? "flex-end" : "flex-start")};
  small {
    font-size: 11px;
    color: #9ca3af;
    margin-top: 2px;
  }
`;

const Bubble = styled.div<{ $mine: boolean }>`
  max-width: 80%;
  padding: 8px 12px;
  border-radius: 12px;
  background: ${(p) => (p.$mine ? "var(--primary-color)" : "white")};
  color: ${(p) => (p.$mine ? "white" : "#111827")};
  border: ${(p) => (p.$mine ? "none" : "1px solid #e5e7eb")};
  font-size: 14px;
  white-space: pre-wrap;
  word-break: break-word;
`;
