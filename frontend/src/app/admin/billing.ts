// 관리자 결제 관리 화면 공용 타입·포맷 함수

export type BillingCycle = "monthly" | "yearly";

export interface TransferRow {
  id: number;
  code: string;
  groupId: number;
  groupName: string;
  billingCycle: BillingCycle;
  amount: number;
  status: "pending" | "confirmed" | "canceled" | "refunded";
  manual?: boolean;
  createdAt: string;
  confirmedAt: string | null;
  periodEnd: string | null;
  refundAmount?: number | null;
  refundedAt?: string | null;
  note: string | null;
  // 확인된 건의 정책상 환불 제안액 (7일 내 전액, 이후 남은 기간 비율)
  suggestedRefund?: number | null;
}

export const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;

export const dateText = (s?: string | null) =>
  s ? new Date(s).toLocaleDateString("ko-KR") : "-";

export const dateTimeText = (s?: string | null) =>
  s ? new Date(s).toLocaleString("ko-KR") : "-";

// 무기한 comp는 2099년 만료로 저장된다
export const periodEndText = (s?: string | null) => {
  if (!s) return "-";
  const d = new Date(s);
  return d.getUTCFullYear() >= 2099 ? "무기한" : d.toLocaleDateString("ko-KR");
};

export const KIND_LABELS: Record<string, string> = {
  paid: "카드",
  transfer: "계좌이체",
  comp: "무료 프로",
};

export const STATUS_LABELS: Record<string, string> = {
  active: "이용 중",
  past_due: "결제 실패(유예)",
  canceled: "종료",
  expired: "만료",
};

export const TRANSFER_STATUS_LABELS: Record<TransferRow["status"], string> = {
  pending: "확인 대기",
  confirmed: "입금 확인",
  canceled: "취소·반려",
  refunded: "환불",
};

export const cycleText = (c: BillingCycle) => (c === "yearly" ? "연" : "월");

export const errorMessage = (error: unknown, fallback: string) =>
  (error as { response?: { data?: { message?: string } } })?.response?.data
    ?.message ?? fallback;

// 엑셀에서 한글이 깨지지 않도록 BOM을 붙인 CSV로 내려받는다.
export function downloadCsv(filename: string, rows: (string | number)[][]) {
  const escape = (v: string | number) => {
    const s = String(v ?? "");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = "\uFEFF" + rows.map((r) => r.map(escape).join(",")).join("\n");
  const url = URL.createObjectURL(
    new Blob([csv], { type: "text/csv;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
