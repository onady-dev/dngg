"use client";

import { Suspense, useEffect, useRef } from "react";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { loadTossPayments } from "@tosspayments/tosspayments-sdk";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import api from "@/lib/axios";
import { showGlobalToast } from "@/lib/toastBus";
import { openChat } from "@/lib/chatBus";
import * as S from "./styles";

type BillingCycle = "monthly" | "yearly";

interface StatusResponse {
  subscribed: boolean;
  status: "none" | "active" | "past_due" | "canceled" | "expired";
  billingCycle: BillingCycle | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  // comp = 결제 없는 무료 프로(창립 그룹·신규 체험), transfer = 계좌이체 기간제.
  // 구버전 백엔드 응답에는 없다.
  kind?: "paid" | "comp" | "transfer" | null;
  tier?: "pro" | "free";
  windowDays?: number;
  monetizationStarted: boolean;
  customerKey: string;
  prices: { monthly: number; yearly: number };
}

interface TransferInfo {
  // false면 계좌 설정이 없는 것 — 기존 카드 결제 흐름을 쓴다.
  enabled: boolean;
  account: {
    bankName: string;
    accountNumber: string;
    accountHolder: string;
  } | null;
  supportUrl: string | null;
  pending: {
    id: number;
    code: string;
    billingCycle: BillingCycle;
    amount: number;
    createdAt: string;
  } | null;
}

interface PaymentsResponse {
  items: Array<{
    id: number;
    orderId?: string;
    // 환불(계좌이체는 운영자가 송금 후 기록). 부분 환불이면 amount보다 작다.
    refundedAmount?: number | null;
    amount: number;
    status: "success" | "failed";
    paidAt: string | null;
    createdAt: string;
  }>;
}

const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;

const copyText = async (text: string, label: string) => {
  try {
    await navigator.clipboard.writeText(text);
    showGlobalToast(`${label}를 복사했어요.`, "success");
  } catch {
    showGlobalToast("복사하지 못했어요. 길게 눌러 직접 복사해 주세요.", "error");
  }
};

// 동호회는 회비에서 낸다 — 1인당 금액으로 보여주면 결제 저항이 줄어든다.
const TYPICAL_TEAM_SIZE = 15;
const perPersonMonthly = (price: number, cycle: BillingCycle) =>
  Math.round((cycle === "yearly" ? price / 12 : price) / TYPICAL_TEAM_SIZE / 10) *
  10;

function SubscriptionContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const [cycle, setCycle] = useState<BillingCycle>("monthly");

  const { data: status, isLoading } = useQuery<StatusResponse>({
    queryKey: ["subscription", "status"],
    queryFn: async () => (await api.get("/subscription/status")).data,
  });

  // 구버전 백엔드에는 이 라우트가 없다(404) — 그때는 카드 결제 흐름으로 남는다.
  const { data: transfer } = useQuery<TransferInfo>({
    queryKey: ["subscription", "transfer"],
    queryFn: async () => (await api.get("/subscription/transfer")).data,
    retry: false,
  });
  const transferMode = !!transfer?.enabled && !!transfer.account;

  const requestTransferMutation = useMutation({
    mutationFn: async (billingCycle: BillingCycle) =>
      (await api.post("/subscription/transfer", { billingCycle })).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["subscription", "transfer"] });
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
    onError: (e: any) => {
      showGlobalToast(
        e?.response?.data?.message ?? "신청하지 못했어요. 잠시 후 다시 시도해 주세요.",
        "error",
      );
      queryClient.invalidateQueries({ queryKey: ["subscription", "transfer"] });
    },
  });

  const cancelTransferMutation = useMutation({
    mutationFn: async (id: number) =>
      (await api.post(`/subscription/transfer/${id}/cancel`)).data,
    onSuccess: () => {
      showGlobalToast("신청을 취소했어요.", "info");
      queryClient.invalidateQueries({ queryKey: ["subscription", "transfer"] });
    },
    onError: (e: any) => {
      showGlobalToast(
        e?.response?.data?.message ?? "취소하지 못했어요.",
        "error",
      );
      queryClient.invalidateQueries({ queryKey: ["subscription", "transfer"] });
    },
  });

  const { data: payments } = useQuery<PaymentsResponse>({
    queryKey: ["subscription", "payments"],
    queryFn: async () => (await api.get("/subscription/payments")).data,
    enabled: !!status?.subscribed,
  });

  const subscribeMutation = useMutation({
    mutationFn: async (params: { authKey: string; billingCycle: BillingCycle }) =>
      (await api.post("/subscription/billing-key", params)).data,
    onSuccess: () => {
      showGlobalToast("구독이 시작되었습니다.", "success");
      queryClient.invalidateQueries({ queryKey: ["subscription"] });
      router.replace("/subscription");
    },
    onError: (e: any) => {
      showGlobalToast(
        e?.response?.data?.message ?? "결제에 실패했습니다.",
        "error",
      );
      router.replace("/subscription");
    },
  });

  // 토스 리다이렉트 복귀: authKey가 있으면 빌링키 발급 + 첫 결제.
  // authKey당 정확히 1회만 제출한다 — StrictMode 이중 실행/리렌더에서 중복 POST가
  // 나가면 두 번째는 이미 소비된 authKey로 실패하므로, ref로 제출 이력을 가드한다.
  const submittedAuthKeyRef = useRef<string | null>(null);
  useEffect(() => {
    const authKey = searchParams.get("authKey");
    const returnedCycle =
      (searchParams.get("cycle") as BillingCycle) ?? "monthly";
    if (authKey && submittedAuthKeyRef.current !== authKey) {
      submittedAuthKeyRef.current = authKey;
      subscribeMutation.mutate({ authKey, billingCycle: returnedCycle });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const cancelMutation = useMutation({
    mutationFn: async () => (await api.post("/subscription/cancel")).data,
    onSuccess: () => {
      showGlobalToast("해지가 예약되었습니다.", "info");
      queryClient.invalidateQueries({ queryKey: ["subscription"] });
    },
  });

  const resumeMutation = useMutation({
    mutationFn: async () => (await api.post("/subscription/resume")).data,
    onSuccess: () => {
      showGlobalToast("구독이 유지됩니다.", "success");
      queryClient.invalidateQueries({ queryKey: ["subscription"] });
    },
  });

  const startBillingAuth = async () => {
    if (!status) return;
    const clientKey = process.env.NEXT_PUBLIC_TOSS_CLIENT_KEY;
    if (!clientKey) {
      showGlobalToast("결제 설정이 누락되었습니다.", "error");
      return;
    }
    const tossPayments = await loadTossPayments(clientKey);
    const payment = tossPayments.payment({ customerKey: status.customerKey });
    await payment.requestBillingAuth({
      method: "CARD",
      successUrl: `${window.location.origin}/subscription?cycle=${cycle}`,
      failUrl: `${window.location.origin}/subscription?fail=1`,
    });
  };

  if (isLoading || !status) {
    return (
      <S.Container>
        <S.Card>불러오는 중…</S.Card>
      </S.Container>
    );
  }

  // 유료화 시작 전에는 결제·입금 신청 화면을 전혀 보여주지 않는다(주소로 직접 들어와도).
  // 서버도 시작 전에는 입금 신청을 거부하고 계좌를 내려주지 않는다.
  if (!status.monetizationStarted) {
    return (
      <S.Container>
        <S.Card>
          <S.Title>구독</S.Title>
          <S.StatusLine>지금은 모든 기능을 무료로 쓰고 있어요.</S.StatusLine>
          <S.Muted>
            전체 순위표·시즌 성적표·케미 랭킹·지난 기록까지 전부 열려 있어요.
            요금제가 생기면 미리 알려드릴게요.
          </S.Muted>
        </S.Card>
      </S.Container>
    );
  }

  const periodEndText = status.currentPeriodEnd
    ? new Date(status.currentPeriodEnd).toLocaleDateString("ko-KR")
    : null;
  const isComp = status.subscribed && status.kind === "comp";
  const isTransfer = status.subscribed && status.kind === "transfer";
  const pending = transferMode ? transfer?.pending ?? null : null;
  const supportUrl = transfer?.supportUrl ?? null;

  const kakaoButton = supportUrl ? (
    <S.KakaoButton href={supportUrl} target="_blank" rel="noopener noreferrer">
      카카오톡으로 문의하기
    </S.KakaoButton>
  ) : (
    // 오픈채팅 링크가 없으면 앱 안 채팅으로 받는다
    <S.ChatButton type="button" onClick={() => openChat()}>
      채팅으로 문의하기
    </S.ChatButton>
  );

  // 결제 전에 불안한 지점(언제 적용되나·환불되나·자동으로 빠져나가나)을 버튼 바로 아래에서 답한다.
  const trustList = (
    <S.TrustList>
      <li>입금이 확인되면 평일 24시간 안에 프로가 적용되고, 메일로 알려드려요.</li>
      <li>입금일로부터 7일 안에는 전액 환불, 이후엔 남은 기간만큼 돌려드려요.</li>
      <li>자동 결제가 없어요. 기간이 끝나면 저절로 멈추고, 미리 안내해 드려요.</li>
    </S.TrustList>
  );

  // 결제 플랜 선택 + 구독 버튼. 무료 플랜과 무료 프로(comp) 기간 모두에서 쓴다
  // (comp 기간 중 결제하면 서버가 comp를 종료하고 유료 구독으로 교체한다).
  const planPicker = (
    <>
      <S.PlanRow>
        <S.PlanButton
          $active={cycle === "monthly"}
          onClick={() => setCycle("monthly")}
        >
          월 {won(status.prices.monthly)}
        </S.PlanButton>
        <S.PlanButton
          $active={cycle === "yearly"}
          onClick={() => setCycle("yearly")}
        >
          연 {won(status.prices.yearly)}
        </S.PlanButton>
      </S.PlanRow>
      <S.StatusLine>
        {TYPICAL_TEAM_SIZE}명 기준 1인당 월{" "}
        {won(
          perPersonMonthly(
            cycle === "yearly" ? status.prices.yearly : status.prices.monthly,
            cycle,
          ),
        )}
      </S.StatusLine>
      {transferMode ? (
        <>
          <S.PrimaryButton
            onClick={() => requestTransferMutation.mutate(cycle)}
            disabled={requestTransferMutation.isPending}
          >
            {requestTransferMutation.isPending
              ? "신청하는 중…"
              : `${won(cycle === "yearly" ? status.prices.yearly : status.prices.monthly)} 계좌이체로 신청하기`}
          </S.PrimaryButton>
          {trustList}
          {kakaoButton}
        </>
      ) : (
        <S.PrimaryButton
          onClick={startBillingAuth}
          disabled={subscribeMutation.isPending}
        >
          {subscribeMutation.isPending ? "처리 중…" : "구독하기"}
        </S.PrimaryButton>
      )}
    </>
  );

  // 신청 후 화면: 진행 단계 + 입금 정보(복사 버튼) + 문의·취소.
  // 확인 대기 중에는 플랜 선택을 숨겨 "또 신청해야 하나?" 하는 혼란을 없앤다.
  const pendingCard =
    pending && transfer?.account ? (
      <S.Card>
        <S.Title>입금 안내</S.Title>
        <S.StatusLine>
          신청번호 <S.CodeTag>{pending.code}</S.CodeTag> ·{" "}
          {pending.billingCycle === "yearly" ? "연간" : "월간"}{" "}
          {won(pending.amount)}
        </S.StatusLine>
        <S.Steps aria-label="진행 단계">
          <S.Step $state="done">신청 완료</S.Step>
          <S.Step $state="current" aria-current="step">
            입금 확인 중
          </S.Step>
          <S.Step $state="todo">프로 적용</S.Step>
        </S.Steps>
        <S.InfoBox>
          <S.InfoRow>
            <dt>은행</dt>
            <dd>{transfer.account.bankName}</dd>
          </S.InfoRow>
          <S.InfoRow>
            <dt>계좌번호</dt>
            <dd>{transfer.account.accountNumber}</dd>
            <S.CopyButton
              type="button"
              onClick={() =>
                copyText(transfer.account!.accountNumber.replace(/[^0-9]/g, ""), "계좌번호")
              }
            >
              복사
            </S.CopyButton>
          </S.InfoRow>
          <S.InfoRow>
            <dt>예금주</dt>
            <dd>{transfer.account.accountHolder} (dn.gg 운영자)</dd>
          </S.InfoRow>
          <S.InfoRow>
            <dt>금액</dt>
            <dd>{won(pending.amount)}</dd>
            <S.CopyButton
              type="button"
              onClick={() => copyText(String(pending.amount), "금액")}
            >
              복사
            </S.CopyButton>
          </S.InfoRow>
          <S.InfoRow>
            <dt>입금자명</dt>
            <dd>{pending.code}</dd>
            <S.CopyButton
              type="button"
              onClick={() => copyText(pending.code, "입금자명")}
            >
              복사
            </S.CopyButton>
          </S.InfoRow>
        </S.InfoBox>
        <S.Callout>
          입금자명을 <strong>{pending.code}</strong>로 바꿔서 보내 주세요. 이
          코드로 팀을 찾아요. 이름 그대로 보냈다면 카카오톡으로 알려 주시면
          바로 확인해 드려요.
        </S.Callout>
        <S.Muted>
          입금이 확인되면 평일 24시간 안에 프로가 적용되고, 가입하신 메일로
          알려드려요. 이 화면은 닫아도 괜찮아요 — 언제든 다시 볼 수 있어요.
        </S.Muted>
        {kakaoButton}
        <S.TextButton
          type="button"
          onClick={() => {
            if (window.confirm("신청을 취소할까요? 이미 입금했다면 취소하지 말고 카카오톡으로 알려 주세요.")) {
              cancelTransferMutation.mutate(pending.id);
            }
          }}
          disabled={cancelTransferMutation.isPending}
        >
          신청 취소
        </S.TextButton>
      </S.Card>
    ) : null;

  return (
    <S.Container>
      {pendingCard}
      <S.Card>
        <S.Title>구독</S.Title>
        {isComp ? (
          <>
            <S.StatusLine>
              무료 프로 이용 중 · {periodEndText}까지
            </S.StatusLine>
            <S.StatusLine>
              기간이 끝나면 자동 결제 없이 무료 플랜(최근{" "}
              {status.windowDays ?? 30}일 기록)으로 바뀌어요.{" "}
              {transferMode
                ? "지금 신청해도 남은 무료 기간 뒤에 이어 붙으니 손해가 없어요."
                : "계속 쓰려면 지금 구독할 수 있어요."}
            </S.StatusLine>
            {!pending && planPicker}
          </>
        ) : isTransfer ? (
          <>
            <S.StatusLine>프로 이용 중 · {periodEndText}까지</S.StatusLine>
            <S.Muted>
              계좌이체 · 자동 결제 없음. 기간이 끝나면 무료 플랜으로 바뀌고,
              2주 전에 메일로 알려드려요.
            </S.Muted>
            {!pending && transferMode && (
              <>
                <S.StatusLine style={{ marginTop: "1.25rem", fontWeight: 700 }}>
                  미리 연장하기
                </S.StatusLine>
                <S.Muted>지금 연장해도 남은 기간 뒤에 이어 붙어요.</S.Muted>
                {planPicker}
              </>
            )}
          </>
        ) : status.subscribed ? (
          <>
            {status.status === "past_due" && (
              <S.StatusLine>
                결제에 실패했습니다. 카드 상태를 확인해 주세요 (유예 기간 중).
              </S.StatusLine>
            )}
            <S.StatusLine>
              {status.cancelAtPeriodEnd
                ? `해지 예약됨 · ${periodEndText}까지 이용 가능`
                : `구독 중 · 다음 결제일 ${periodEndText}`}
            </S.StatusLine>
            {status.cancelAtPeriodEnd ? (
              <S.SecondaryButton
                onClick={() => resumeMutation.mutate()}
                disabled={resumeMutation.isPending}
              >
                해지 취소
              </S.SecondaryButton>
            ) : (
              <S.SecondaryButton
                onClick={() => cancelMutation.mutate()}
                disabled={cancelMutation.isPending}
              >
                구독 해지
              </S.SecondaryButton>
            )}
          </>
        ) : (
          <>
            <S.StatusLine>
              {status.monetizationStarted
                ? `무료 플랜 · 기록은 무제한, 통계는 최근 ${status.windowDays ?? 30}일만 볼 수 있어요`
                : "유료화 시작 전 — 모든 기능 무료"}
            </S.StatusLine>
            <S.StatusLine>
              프로: 전체 순위표 · 시즌 성적표 · 케미 랭킹 · 지난 시즌 전체 기록
            </S.StatusLine>
            {!pending && planPicker}
          </>
        )}
      </S.Card>

      {status.subscribed && payments && payments.items.length > 0 && (
        <S.Card>
          <S.Title>결제 내역</S.Title>
          {payments.items.map((p) => (
            <S.PaymentItem key={p.id}>
              <span>
                {new Date(p.paidAt ?? p.createdAt).toLocaleDateString("ko-KR")}
              </span>
              <span>
                {won(p.amount)}
                {p.orderId?.startsWith("transfer_") ? " · 계좌이체" : ""} ·{" "}
                {p.status !== "success"
                  ? "실패"
                  : p.refundedAmount
                    ? `${won(p.refundedAmount)} 환불됨`
                    : "완료"}
              </span>
            </S.PaymentItem>
          ))}
        </S.Card>
      )}
    </S.Container>
  );
}

export default function SubscriptionPage() {
  return (
    <Suspense
      fallback={
        <S.Container>
          <S.Card>불러오는 중…</S.Card>
        </S.Container>
      }
    >
      <SubscriptionContent />
    </Suspense>
  );
}
