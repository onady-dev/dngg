"use client";

import { useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/axios";
import { useToast } from "@/app/components/ui/Toast";
import * as S from "./styles";
import { CardFallback } from "./CardFallback";
import {
  BillingCycle,
  TransferRow,
  TRANSFER_STATUS_LABELS,
  cycleText,
  dateText,
  dateTimeText,
  downloadCsv,
  errorMessage,
  won,
} from "./billing";

type RefundMode = "deduct" | "now" | "keep";

const REFUND_MODES: { value: RefundMode; label: string }[] = [
  { value: "deduct", label: "환불한 만큼 기간 차감" },
  { value: "now", label: "프로 즉시 종료" },
  { value: "keep", label: "기간 그대로 유지" },
];

// 계좌이체 입금 관리: 확인 대기 처리 · 신청 없는 입금 직접 등록 · 환불 기록 · 장부 CSV
export function TransferCard({
  groups,
}: {
  groups: { id: number; name: string }[];
}) {
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: ["admin"] });

  const transfersQuery = useQuery<TransferRow[]>({
    queryKey: ["admin", "transfers"],
    queryFn: async () => (await api.get("/admin/transfers")).data,
  });
  const transfers = transfersQuery.data ?? [];
  const pending = transfers.filter((t) => t.status === "pending");
  const done = transfers.filter((t) => t.status !== "pending");

  // ── 확인·반려 ──
  const confirmMutation = useMutation({
    mutationFn: async (id: number) =>
      (await api.post(`/admin/transfers/${id}/confirm`)).data,
    onSuccess: () => {
      showToast("입금을 확인하고 프로를 적용했습니다. 확인 메일이 나갑니다.", "success");
      invalidate();
    },
    onError: (e) => {
      showToast(errorMessage(e, "입금 확인에 실패했습니다."), "error");
      invalidate();
    },
  });

  const rejectMutation = useMutation({
    mutationFn: async (p: { id: number; note: string }) =>
      (await api.post(`/admin/transfers/${p.id}/reject`, { note: p.note })).data,
    onSuccess: () => {
      showToast("반려했습니다. 고객에게 사유가 메일로 갑니다.", "info");
      invalidate();
    },
    onError: (e) => showToast(errorMessage(e, "반려에 실패했습니다."), "error"),
  });

  const handleConfirm = (t: TransferRow) => {
    if (
      window.confirm(
        `통장에 입금자명 ${t.code}, ${won(t.amount)}이 들어온 것을 확인했나요?\n\n` +
          `${t.groupName}에 ${t.billingCycle === "yearly" ? "1년" : "1개월"} 프로를 적용하고 확인 메일을 보냅니다.`,
      )
    ) {
      confirmMutation.mutate(t.id);
    }
  };

  const handleReject = (t: TransferRow) => {
    const note = window.prompt(
      `${t.code} (${t.groupName}) 신청을 반려합니다.\n고객에게 메일로 사유가 전달됩니다.`,
      "입금이 확인되지 않았어요",
    );
    if (note === null) return;
    rejectMutation.mutate({ id: t.id, note });
  };

  // ── 수동 등록 ──
  const [manualOpen, setManualOpen] = useState(false);
  const [manual, setManual] = useState<{
    groupId: string;
    billingCycle: BillingCycle;
    amount: string;
    note: string;
  }>({ groupId: "", billingCycle: "yearly", amount: "", note: "" });

  const manualMutation = useMutation({
    mutationFn: async () =>
      (
        await api.post("/admin/transfers/manual", {
          groupId: Number(manual.groupId),
          billingCycle: manual.billingCycle,
          ...(manual.amount ? { amount: Number(manual.amount) } : {}),
          ...(manual.note.trim() ? { note: manual.note.trim() } : {}),
        })
      ).data as { code: string; periodEnd: string },
    onSuccess: (data) => {
      showToast(
        `${data.code}로 등록했습니다. 프로 ${dateText(data.periodEnd)}까지, 확인 메일이 나갑니다.`,
        "success",
      );
      setManual({ groupId: "", billingCycle: "yearly", amount: "", note: "" });
      setManualOpen(false);
      invalidate();
    },
    onError: (e) => showToast(errorMessage(e, "등록에 실패했습니다."), "error"),
  });

  const handleManualSubmit = () => {
    const group = groups.find((g) => String(g.id) === manual.groupId);
    if (!group) {
      showToast("그룹을 선택하세요.", "error");
      return;
    }
    if (manual.amount && !(Number(manual.amount) > 0)) {
      showToast("금액은 숫자로 적어주세요.", "error");
      return;
    }
    if (
      window.confirm(
        `${group.name}의 입금을 등록합니다.\n` +
          `${manual.billingCycle === "yearly" ? "연간" : "월간"} · ${manual.amount ? won(Number(manual.amount)) : "현재 가격"}\n\n` +
          "통장 입금을 확인했나요? 등록하면 바로 프로가 적용되고 확인 메일이 나갑니다.",
      )
    ) {
      manualMutation.mutate();
    }
  };

  // ── 환불 ──
  const [refundFor, setRefundFor] = useState<number | null>(null);
  const [refund, setRefund] = useState<{
    amount: string;
    mode: RefundMode;
    note: string;
  }>({ amount: "", mode: "deduct", note: "" });

  const openRefund = (t: TransferRow) => {
    setRefundFor(refundFor === t.id ? null : t.id);
    setRefund({
      amount: String(t.suggestedRefund ?? t.amount),
      mode: "deduct",
      note: "",
    });
  };

  const refundMutation = useMutation({
    mutationFn: async (id: number) =>
      (
        await api.post(`/admin/transfers/${id}/refund`, {
          amount: Number(refund.amount),
          mode: refund.mode,
          ...(refund.note.trim() ? { note: refund.note.trim() } : {}),
        })
      ).data as { proEnd: string | null },
    onSuccess: (data) => {
      showToast(
        `환불을 기록했습니다. 프로: ${data.proEnd ? `${dateText(data.proEnd)}까지` : "종료"}. 고객에게 안내 메일이 나갑니다.`,
        "success",
      );
      setRefundFor(null);
      invalidate();
    },
    onError: (e) => showToast(errorMessage(e, "환불 기록에 실패했습니다."), "error"),
  });

  const handleRefundSubmit = (t: TransferRow) => {
    const amount = Number(refund.amount);
    if (!(amount > 0) || amount > t.amount) {
      showToast(`환불 금액은 1원 ~ ${won(t.amount)} 사이여야 합니다.`, "error");
      return;
    }
    const modeLabel = REFUND_MODES.find((m) => m.value === refund.mode)?.label;
    if (
      window.confirm(
        `${t.code} (${t.groupName})에 ${won(amount)}을 이미 송금했나요?\n\n` +
          `이 버튼은 돈을 보내지 않고 기록만 합니다.\n프로: ${modeLabel}\n고객에게 환불 안내 메일이 나갑니다.`,
      )
    ) {
      refundMutation.mutate(t.id);
    }
  };

  // ── CSV ──
  const [exporting, setExporting] = useState(false);
  const handleExport = async () => {
    setExporting(true);
    try {
      const rows: TransferRow[] = (
        await api.get("/admin/transfers", { params: { scope: "all" } })
      ).data;
      downloadCsv(`dngg-입금내역-${new Date().toISOString().slice(0, 10)}.csv`, [
        [
          "입금자명",
          "그룹",
          "플랜",
          "입금액",
          "상태",
          "신청일",
          "확인일",
          "이용기간 끝",
          "환불액",
          "환불일",
          "직접등록",
          "메모",
        ],
        ...rows.map((t) => [
          t.code,
          t.groupName,
          t.billingCycle === "yearly" ? "연간" : "월간",
          t.amount,
          TRANSFER_STATUS_LABELS[t.status],
          dateTimeText(t.createdAt),
          dateTimeText(t.confirmedAt),
          dateText(t.periodEnd),
          t.refundAmount ?? "",
          dateTimeText(t.refundedAt ?? null),
          t.manual ? "Y" : "",
          t.note ?? "",
        ]),
      ]);
    } catch (e) {
      showToast(errorMessage(e, "내보내기에 실패했습니다."), "error");
    } finally {
      setExporting(false);
    }
  };

  return (
    <S.Card>
      <S.CardTitle>
        계좌이체 입금{" "}
        {pending.length > 0 && <S.Badge $tone="warn">대기 {pending.length}건</S.Badge>}
      </S.CardTitle>
      {transfersQuery.isPending || transfersQuery.isError ? (
        <CardFallback
          isPending={transfersQuery.isPending}
          onRetry={() => void transfersQuery.refetch()}
        />
      ) : (
        <>
          <S.StatusLine>
            통장 입금자명(DN0000)과 금액을 맞춰 보고 확인하세요. 고객에게
            &quot;평일 24시간 안에 확인&quot;이라고 안내하고 있습니다.
          </S.StatusLine>

          {pending.length === 0 ? (
            <S.StatusLine>대기 중인 신청 없음</S.StatusLine>
          ) : (
            <S.TableWrap>
              <S.Table>
                <thead>
                  <tr>
                    <th>입금자명</th>
                    <th>그룹</th>
                    <th>금액</th>
                    <th>신청</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {pending.map((t) => (
                    <tr key={t.id}>
                      <td>
                        <strong>{t.code}</strong>
                      </td>
                      <td>{t.groupName}</td>
                      <td>
                        {won(t.amount)} ({cycleText(t.billingCycle)})
                      </td>
                      <td>{dateTimeText(t.createdAt)}</td>
                      <td>
                        <S.SmallButton
                          onClick={() => handleConfirm(t)}
                          disabled={confirmMutation.isPending}
                        >
                          입금 확인
                        </S.SmallButton>{" "}
                        <S.SmallButton
                          onClick={() => handleReject(t)}
                          disabled={rejectMutation.isPending}
                        >
                          반려
                        </S.SmallButton>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </S.Table>
            </S.TableWrap>
          )}

          <S.FormRow>
            <S.SmallButton onClick={() => setManualOpen((v) => !v)}>
              {manualOpen ? "직접 등록 닫기" : "+ 신청 없이 들어온 입금 등록"}
            </S.SmallButton>
            <S.SmallButton onClick={handleExport} disabled={exporting}>
              {exporting ? "내보내는 중..." : "전체 입금 내역 CSV"}
            </S.SmallButton>
          </S.FormRow>

          {manualOpen && (
            <S.Panel>
              <S.Hint>
                카카오톡 등으로 연락 온 입금처럼 신청이 없는 경우에 씁니다.
                등록하면 바로 프로가 적용되고(남은 기간 뒤에 이어 붙음) 확인
                메일이 나갑니다.
              </S.Hint>
              <S.FormRow>
                <label>
                  그룹
                  <S.Select
                    value={manual.groupId}
                    onChange={(e) =>
                      setManual((m) => ({ ...m, groupId: e.target.value }))
                    }
                  >
                    <option value="">선택</option>
                    {groups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </S.Select>
                </label>
                <label>
                  플랜
                  <S.Select
                    value={manual.billingCycle}
                    onChange={(e) =>
                      setManual((m) => ({
                        ...m,
                        billingCycle: e.target.value as BillingCycle,
                      }))
                    }
                  >
                    <option value="yearly">연간</option>
                    <option value="monthly">월간</option>
                  </S.Select>
                </label>
                <label>
                  금액
                  <S.Input
                    inputMode="numeric"
                    placeholder="비우면 현재 가격"
                    value={manual.amount}
                    onChange={(e) =>
                      setManual((m) => ({
                        ...m,
                        amount: e.target.value.replace(/[^0-9]/g, ""),
                      }))
                    }
                    style={{ width: "8rem" }}
                  />
                </label>
              </S.FormRow>
              <S.FormRow>
                <label style={{ flex: 1 }}>
                  메모
                  <S.Input
                    maxLength={100}
                    placeholder="예: 카톡 문의 후 입금, 입금자명 홍길동"
                    value={manual.note}
                    onChange={(e) =>
                      setManual((m) => ({ ...m, note: e.target.value }))
                    }
                    style={{ flex: 1 }}
                  />
                </label>
                <S.PrimaryButton
                  onClick={handleManualSubmit}
                  disabled={manualMutation.isPending}
                >
                  등록
                </S.PrimaryButton>
              </S.FormRow>
            </S.Panel>
          )}

          {done.length > 0 && (
            <>
              <S.Hint>최근 처리 30건</S.Hint>
              <S.TableWrap>
                <S.Table>
                  <thead>
                    <tr>
                      <th>입금자명</th>
                      <th>그룹</th>
                      <th>금액</th>
                      <th>결과</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {done.map((t) => (
                      <TransferDoneRow
                        key={t.id}
                        t={t}
                        refundOpen={refundFor === t.id}
                        onToggleRefund={() => openRefund(t)}
                        refundForm={
                          <S.Panel>
                            <S.Hint>
                              먼저 고객 계좌로 송금한 뒤 기록하세요. 정책 제안액{" "}
                              <strong>{won(t.suggestedRefund ?? t.amount)}</strong>{" "}
                              (확인 후 7일 안 전액, 이후 남은 기간만큼)
                            </S.Hint>
                            <S.FormRow>
                              <label>
                                환불액
                                <S.Input
                                  inputMode="numeric"
                                  value={refund.amount}
                                  onChange={(e) =>
                                    setRefund((r) => ({
                                      ...r,
                                      amount: e.target.value.replace(/[^0-9]/g, ""),
                                    }))
                                  }
                                  style={{ width: "7rem" }}
                                />
                              </label>
                              <label>
                                프로
                                <S.Select
                                  value={refund.mode}
                                  onChange={(e) =>
                                    setRefund((r) => ({
                                      ...r,
                                      mode: e.target.value as RefundMode,
                                    }))
                                  }
                                >
                                  {REFUND_MODES.map((m) => (
                                    <option key={m.value} value={m.value}>
                                      {m.label}
                                    </option>
                                  ))}
                                </S.Select>
                              </label>
                            </S.FormRow>
                            <S.FormRow>
                              <label style={{ flex: 1 }}>
                                사유
                                <S.Input
                                  maxLength={100}
                                  placeholder="예: 단순 변심, 팀 해체"
                                  value={refund.note}
                                  onChange={(e) =>
                                    setRefund((r) => ({ ...r, note: e.target.value }))
                                  }
                                  style={{ flex: 1 }}
                                />
                              </label>
                              <S.DangerButton
                                onClick={() => handleRefundSubmit(t)}
                                disabled={refundMutation.isPending}
                              >
                                환불 기록
                              </S.DangerButton>
                            </S.FormRow>
                          </S.Panel>
                        }
                      />
                    ))}
                  </tbody>
                </S.Table>
              </S.TableWrap>
            </>
          )}
        </>
      )}
    </S.Card>
  );
}

// 처리된 신청 한 줄 + (확인된 건이면) 펼치는 환불 폼
function TransferDoneRow({
  t,
  refundOpen,
  onToggleRefund,
  refundForm,
}: {
  t: TransferRow;
  refundOpen: boolean;
  onToggleRefund: () => void;
  refundForm: ReactNode;
}) {
  return (
    <>
      <tr>
        <td>
          {t.code}
          {t.manual ? " (직접)" : ""}
        </td>
        <td>{t.groupName}</td>
        <td>{won(t.amount)}</td>
        <td>
          {t.status === "confirmed" ? (
            <S.Badge $tone="ok">확인 ~{dateText(t.periodEnd)}</S.Badge>
          ) : t.status === "refunded" ? (
            <S.Badge $tone="warn" title={t.note ?? undefined}>
              환불 {won(t.refundAmount ?? 0)}
            </S.Badge>
          ) : (
            <S.Badge $tone="muted" title={t.note ?? undefined}>
              취소·반려{t.note ? ` · ${t.note}` : ""}
            </S.Badge>
          )}
        </td>
        <td>
          {t.status === "confirmed" && (
            <S.SmallButton onClick={onToggleRefund}>
              {refundOpen ? "닫기" : "환불"}
            </S.SmallButton>
          )}
        </td>
      </tr>
      {refundOpen && (
        <tr>
          <td colSpan={5}>{refundForm}</td>
        </tr>
      )}
    </>
  );
}
