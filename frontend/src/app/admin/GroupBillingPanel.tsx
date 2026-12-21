"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/axios";
import { useToast } from "@/app/components/ui/Toast";
import * as S from "./styles";
import { CardFallback } from "./CardFallback";
import {
  KIND_LABELS,
  STATUS_LABELS,
  TRANSFER_STATUS_LABELS,
  TransferRow,
  dateText,
  dateTimeText,
  errorMessage,
  periodEndText,
  won,
} from "./billing";

interface SubscriptionRow {
  id: number;
  kind: string;
  status: string;
  billingCycle: string;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  cancelAtPeriodEnd: boolean;
  note: string | null;
  createdAt: string;
}

interface GroupBilling {
  group: { id: number; name: string; isDeleted: boolean };
  contacts: { email: string; name: string | null; isEmail: boolean }[];
  activeSubscription: SubscriptionRow | null;
  subscriptions: SubscriptionRow[];
  payments: {
    id: number;
    amount: number;
    status: string;
    orderId: string;
    paidAt: string | null;
    refundedAmount: number | null;
    refundedAt: string | null;
    failReason: string | null;
    createdAt: string;
  }[];
  transfers: TransferRow[];
}

// date input(YYYY-MM-DD)을 KST 그날 끝으로 — "6월 1일까지"가 6월 1일 하루를 포함하게.
const kstEndOfDay = (date: string) => `${date}T23:59:59+09:00`;
const toDateInput = (iso: string) => {
  const kst = new Date(new Date(iso).getTime() + 9 * 60 * 60 * 1000);
  return kst.toISOString().slice(0, 10);
};

// 그룹 한 곳의 결제 상세와 프로 켜기·끄기·만료일 변경
export function GroupBillingPanel({ groupId }: { groupId: number }) {
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: ["admin"] });

  const query = useQuery<GroupBilling>({
    queryKey: ["admin", "group-billing", groupId],
    queryFn: async () =>
      (await api.get(`/admin/groups/${groupId}/billing`)).data,
  });
  const data = query.data;
  const active = data?.activeSubscription ?? null;

  const [periodDate, setPeriodDate] = useState("");

  const endMutation = useMutation({
    mutationFn: async () =>
      (await api.post(`/admin/groups/${groupId}/pro/end`)).data,
    onSuccess: () => {
      showToast("프로를 종료했습니다.", "info");
      invalidate();
    },
    onError: (e) => showToast(errorMessage(e, "종료에 실패했습니다."), "error"),
  });

  const periodMutation = useMutation({
    mutationFn: async (date: string) =>
      (
        await api.post(`/admin/groups/${groupId}/pro/period`, {
          periodEnd: kstEndOfDay(date),
        })
      ).data,
    onSuccess: () => {
      showToast("만료일을 바꿨습니다.", "success");
      setPeriodDate("");
      invalidate();
    },
    onError: (e) =>
      showToast(errorMessage(e, "만료일 변경에 실패했습니다."), "error"),
  });

  if (query.isPending || query.isError || !data) {
    return (
      <S.Panel>
        <CardFallback
          isPending={query.isPending}
          onRetry={() => void query.refetch()}
        />
      </S.Panel>
    );
  }

  const handleEnd = () => {
    if (!active) return;
    const warn =
      active.kind === "paid"
        ? "\n카드 자동결제 구독입니다. 종료하면 다음 결제도 멈춥니다."
        : active.kind === "transfer"
          ? "\n돈을 낸 기간입니다. 환불이 필요하면 입금 카드에서 [환불]로 처리하는 편이 기록이 남습니다."
          : "";
    if (
      window.confirm(
        `${data.group.name}의 프로(${KIND_LABELS[active.kind] ?? active.kind})를 지금 끕니다.${warn}`,
      )
    ) {
      endMutation.mutate();
    }
  };

  const handlePeriod = () => {
    if (!periodDate) {
      showToast("날짜를 고르세요.", "error");
      return;
    }
    if (
      window.confirm(
        `${data.group.name}의 프로 만료일을 ${periodDate}(그날 끝까지)로 바꿉니다.`,
      )
    ) {
      periodMutation.mutate(periodDate);
    }
  };

  const emails = data.contacts.filter((c) => c.isEmail).map((c) => c.email);

  return (
    <S.Panel>
      <S.PanelTitle>현재 프로</S.PanelTitle>
      {active ? (
        <>
          <S.FormRow>
            <S.Badge $tone={active.kind === "comp" ? "muted" : "ok"}>
              {KIND_LABELS[active.kind] ?? active.kind}
            </S.Badge>
            <span>
              {STATUS_LABELS[active.status] ?? active.status} ·{" "}
              {periodEndText(active.currentPeriodEnd)}까지
              {active.note ? ` · ${active.note}` : ""}
            </span>
          </S.FormRow>
          <S.FormRow>
            {active.kind !== "paid" && (
              <>
                <label>
                  만료일
                  <S.Input
                    type="date"
                    value={periodDate || toDateInput(active.currentPeriodEnd)}
                    onChange={(e) => setPeriodDate(e.target.value)}
                  />
                </label>
                <S.SmallButton
                  onClick={handlePeriod}
                  disabled={periodMutation.isPending || !periodDate}
                >
                  만료일 변경
                </S.SmallButton>
              </>
            )}
            <S.DangerButton
              onClick={handleEnd}
              disabled={endMutation.isPending}
              style={{ padding: "0.3rem 0.7rem", fontSize: "0.8rem" }}
            >
              프로 끄기
            </S.DangerButton>
          </S.FormRow>
          <S.Hint>
            만료일 변경은 장애 보상·실수 정정용입니다. 돈을 받은 연장은 입금
            카드의 &quot;신청 없이 들어온 입금 등록&quot;으로 해야 매출에
            잡힙니다.
          </S.Hint>
        </>
      ) : (
        <S.Hint>
          프로 없음 — 켜려면 그룹 표의 [프로 부여](무료) 또는 입금 카드의
          직접 등록(유료)을 쓰세요.
        </S.Hint>
      )}

      <S.PanelTitle>연락처</S.PanelTitle>
      {data.contacts.length === 0 ? (
        <S.Hint>계정 없음</S.Hint>
      ) : (
        <>
          {data.contacts.map((c) => (
            <S.Hint key={c.email}>
              {c.isEmail ? (
                <a href={`mailto:${c.email}`}>{c.email}</a>
              ) : (
                `${c.email} (레거시 아이디 — 메일 못 받음)`
              )}
              {c.name ? ` · ${c.name}` : ""}
            </S.Hint>
          ))}
          {emails.length === 0 && (
            <S.Hint>
              ⚠ 메일을 받을 수 있는 계정이 없어 확인·환불·만료 안내가 가지
              않습니다. 카카오톡으로 직접 연락하세요.
            </S.Hint>
          )}
        </>
      )}

      <S.PanelTitle>결제 내역</S.PanelTitle>
      {data.payments.length === 0 ? (
        <S.Hint>없음</S.Hint>
      ) : (
        <S.TableWrap>
          <S.Table>
            <thead>
              <tr>
                <th>일시</th>
                <th>방법</th>
                <th>금액</th>
                <th>결과</th>
              </tr>
            </thead>
            <tbody>
              {data.payments.map((p) => (
                <tr key={p.id}>
                  <td>{dateTimeText(p.paidAt ?? p.createdAt)}</td>
                  <td>
                    {p.orderId.startsWith("transfer_") ? "계좌이체" : "카드"}
                  </td>
                  <td>{won(p.amount)}</td>
                  <td>
                    {p.status !== "success" ? (
                      <S.Badge $tone="warn" title={p.failReason ?? undefined}>
                        실패
                      </S.Badge>
                    ) : p.refundedAmount ? (
                      <S.Badge $tone="warn">
                        환불 {won(p.refundedAmount)} ({dateText(p.refundedAt)})
                      </S.Badge>
                    ) : (
                      <S.Badge $tone="ok">완료</S.Badge>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </S.Table>
        </S.TableWrap>
      )}

      <S.PanelTitle>입금 신청 이력</S.PanelTitle>
      {data.transfers.length === 0 ? (
        <S.Hint>없음</S.Hint>
      ) : (
        <S.TableWrap>
          <S.Table>
            <tbody>
              {data.transfers.map((t) => (
                <tr key={t.id}>
                  <td>
                    {t.code}
                    {t.manual ? " (직접)" : ""}
                  </td>
                  <td>{won(t.amount)}</td>
                  <td>{TRANSFER_STATUS_LABELS[t.status]}</td>
                  <td>{dateText(t.createdAt)}</td>
                  <td>{t.note ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </S.Table>
        </S.TableWrap>
      )}

      <S.PanelTitle>구독 이력</S.PanelTitle>
      <S.TableWrap>
        <S.Table>
          <tbody>
            {data.subscriptions.map((sub) => (
              <tr key={sub.id}>
                <td>{KIND_LABELS[sub.kind] ?? sub.kind}</td>
                <td>{STATUS_LABELS[sub.status] ?? sub.status}</td>
                <td>
                  {dateText(sub.currentPeriodStart)} ~{" "}
                  {periodEndText(sub.currentPeriodEnd)}
                </td>
                <td>{sub.note ?? ""}</td>
              </tr>
            ))}
          </tbody>
        </S.Table>
      </S.TableWrap>
    </S.Panel>
  );
}
