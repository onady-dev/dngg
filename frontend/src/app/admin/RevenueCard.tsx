"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/axios";
import * as S from "./styles";
import { CardFallback } from "./CardFallback";
import { KIND_LABELS, dateText, won } from "./billing";

interface Revenue {
  months: {
    month: string;
    gross: number;
    refunds: number;
    net: number;
    count: number;
  }[];
  totals: { gross: number; refunds: number; net: number; count: number };
  activeByKind: { paid: number; transfer: number; comp: number };
  pendingTransfers: number;
}

interface ExpiringRow {
  groupId: number;
  groupName: string;
  kind: string;
  periodEnd: string;
}

const EXPIRING_DAYS = 30;

// 매출 요약 + 곧 끝나는 프로(연장 연락 대상). 숫자는 모두 서버 집계(KST 월 기준).
export function RevenueCard({
  onOpenGroup,
}: {
  onOpenGroup: (groupId: number) => void;
}) {
  const revenueQuery = useQuery<Revenue>({
    queryKey: ["admin", "revenue"],
    queryFn: async () => (await api.get("/admin/revenue")).data,
  });
  const expiringQuery = useQuery<ExpiringRow[]>({
    queryKey: ["admin", "expiring"],
    queryFn: async () =>
      (await api.get("/admin/expiring", { params: { days: EXPIRING_DAYS } }))
        .data,
  });
  const revenue = revenueQuery.data;
  const thisMonth = revenue?.months[0];
  // 매출이 있었던 달만 보여준다 (이번 달은 0이어도 표시)
  const months = (revenue?.months ?? []).filter(
    (m, i) => i === 0 || m.gross > 0 || m.refunds > 0,
  );
  const expiring = expiringQuery.data ?? [];

  return (
    <S.Card>
      <S.CardTitle>매출·프로 현황</S.CardTitle>
      {revenueQuery.isPending || revenueQuery.isError || !revenue ? (
        <CardFallback
          isPending={revenueQuery.isPending}
          onRetry={() => void revenueQuery.refetch()}
        />
      ) : (
        <>
          <S.StatGrid>
            <S.Stat>
              <span>이번 달 순매출</span>
              <strong>{won(thisMonth?.net ?? 0)}</strong>
            </S.Stat>
            <S.Stat>
              <span>누적 순매출</span>
              <strong>{won(revenue.totals.net)}</strong>
            </S.Stat>
            <S.Stat>
              <span>돈 내는 그룹</span>
              <strong>
                {revenue.activeByKind.transfer + revenue.activeByKind.paid}곳
              </strong>
            </S.Stat>
            <S.Stat>
              <span>무료 프로 그룹</span>
              <strong>{revenue.activeByKind.comp}곳</strong>
            </S.Stat>
          </S.StatGrid>

          <S.TableWrap>
            <S.Table>
              <thead>
                <tr>
                  <th>월</th>
                  <th>입금</th>
                  <th>환불</th>
                  <th>순매출</th>
                  <th>건수</th>
                </tr>
              </thead>
              <tbody>
                {months.map((m) => (
                  <tr key={m.month}>
                    <td>{m.month}</td>
                    <td>{won(m.gross)}</td>
                    <td>{m.refunds ? `-${won(m.refunds)}` : "-"}</td>
                    <td>
                      <strong>{won(m.net)}</strong>
                    </td>
                    <td>{m.count}</td>
                  </tr>
                ))}
              </tbody>
            </S.Table>
          </S.TableWrap>
          <S.Hint>
            누적 입금 {won(revenue.totals.gross)} · 환불{" "}
            {won(revenue.totals.refunds)} · {revenue.totals.count}건. 장부용
            상세는 아래 입금 카드의 CSV로 내려받으세요.
          </S.Hint>
        </>
      )}

      <S.PanelTitle style={{ marginTop: "1rem" }}>
        {EXPIRING_DAYS}일 안에 끝나는 프로 (연장 연락 대상)
      </S.PanelTitle>
      {expiringQuery.isPending || expiringQuery.isError ? (
        <CardFallback
          isPending={expiringQuery.isPending}
          onRetry={() => void expiringQuery.refetch()}
        />
      ) : expiring.length === 0 ? (
        <S.Hint>없음</S.Hint>
      ) : (
        <S.TableWrap>
          <S.Table>
            <tbody>
              {expiring.map((row) => (
                <tr key={`${row.groupId}-${row.periodEnd}`}>
                  <td>{row.groupName}</td>
                  <td>{KIND_LABELS[row.kind] ?? row.kind}</td>
                  <td>~{dateText(row.periodEnd)}</td>
                  <td>
                    <S.SmallButton onClick={() => onOpenGroup(row.groupId)}>
                      결제 관리
                    </S.SmallButton>
                  </td>
                </tr>
              ))}
            </tbody>
          </S.Table>
        </S.TableWrap>
      )}
    </S.Card>
  );
}
