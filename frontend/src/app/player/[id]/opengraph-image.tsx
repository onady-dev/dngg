import { ImageResponse } from "next/og";
import { readFile } from "fs/promises";
import { join } from "path";
import {
  ACCENT,
  INK,
  MUTED,
  basketballSvg,
  dataUri,
  labelPositions,
  radarSvg,
} from "@/lib/ogCard";
import { buildHeadline } from "./report";
import { PlayerContribution, PlayerTeamImpact } from "./types";

// 선수 리포트 공유 카드 (OG 이미지). 링크 공유 시 카카오톡/밴드 미리보기로 노출된다.
// 페이지의 "팀 공헌 지수" 카드와 같은 6축·점수·헤드라인을 쓴다.
export const runtime = "nodejs";
export const alt = "선수 팀 공헌 리포트 - dn.gg";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// 점수는 40~99라 페이지 레이더와 같이 30을 바닥으로 0~100 도형 척도로 바꾼다.
const toShape = (score: number | null) =>
  score === null ? 5 : Math.max(5, Math.min(100, ((score - 30) / 70) * 100));

async function getJson<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, { cache: "no-store" });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

export default async function Image({ params }: { params: { id: string } }) {
  const id = params.id;
  const api = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3010";

  const fontDir = join(process.cwd(), "public", "fonts");
  const [regular, bold] = await Promise.all([
    readFile(join(fontDir, "Pretendard-Regular.otf")),
    readFile(join(fontDir, "Pretendard-Bold.otf")),
  ]);
  const fonts = [
    { name: "Pretendard", data: regular, weight: 400 as const, style: "normal" as const },
    { name: "Pretendard", data: bold, weight: 700 as const, style: "normal" as const },
  ];

  // 카드 데이터 (실패해도 브랜드 카드로 폴백)
  const [player, contribution, impact] = await Promise.all([
    getJson<{ name?: string }>(`${api}/player/${id}`),
    getJson<PlayerContribution>(`${api}/player/${id}/contribution`),
    getJson<PlayerTeamImpact>(`${api}/player/${id}/team-impact`),
  ]);
  const name = player?.name ?? "선수";

  // 레이더(무료)와 OVR·순위(프로)를 따로 판정한다. 무료 플랜 응답은 ovr·rank가 null이어도
  // 레이더 점수는 남아 있으므로, 공유 카드(무료)에서 레이더가 사라지지 않게 한다.
  const hasRadar =
    !!contribution?.hasData &&
    contribution.axes.length >= 3 &&
    contribution.axes.some((a) => a.score !== null);
  const ranked =
    hasRadar && contribution!.ovr !== null && contribution!.rank !== null;
  const axes = hasRadar ? contribution!.axes : [];
  const headline = buildHeadline(name, contribution, impact);

  const RADAR_BOX = 520;
  const radar = hasRadar
    ? radarSvg(
        axes.map((a) => toShape(a.score)),
        RADAR_BOX,
        axes.some((a) => a.groupAvgScore !== null)
          ? axes.map((a) => toShape(a.groupAvgScore ?? 70))
          : undefined,
      )
    : null;
  const labels = hasRadar
    ? labelPositions(axes.length, RADAR_BOX).map((pos, i) => ({
        ...pos,
        label: axes[i].label,
        score: axes[i].score === null ? "—" : String(axes[i].score),
      }))
    : [];

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          backgroundColor: "white",
          fontFamily: "Pretendard",
          padding: 56,
        }}
      >
        <div style={{ display: "flex", flex: 1, alignItems: "center" }}>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              width: 460,
              justifyContent: "center",
            }}
          >
            <div style={{ display: "flex", fontSize: 28, color: MUTED, fontWeight: 700 }}>
              팀 공헌 리포트
            </div>
            <div
              style={{ display: "flex", fontSize: 76, color: INK, fontWeight: 700, lineHeight: 1.15 }}
            >
              {name}
            </div>
            {hasRadar ? (
              // next/og(satori)는 Fragment 자식을 세로로 쌓지 않아 명시적인 column div로 감싼다.
              <div style={{ display: "flex", flexDirection: "column" }}>
                <div
                  style={{
                    display: "flex",
                    fontSize: 34,
                    color: ACCENT,
                    fontWeight: 700,
                    marginTop: 12,
                    lineHeight: 1.3,
                  }}
                >
                  {headline.title}
                </div>
                {ranked ? (
                  <div style={{ display: "flex", alignItems: "center", marginTop: 28 }}>
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        backgroundColor: ACCENT,
                        color: "white",
                        borderRadius: 18,
                        padding: "10px 22px",
                      }}
                    >
                      <div style={{ display: "flex", fontSize: 20 }}>OVR</div>
                      <div style={{ display: "flex", fontSize: 56, fontWeight: 700, lineHeight: 1 }}>
                        {String(contribution!.ovr)}
                      </div>
                    </div>
                    <div style={{ display: "flex", fontSize: 28, color: MUTED, marginLeft: 22 }}>
                      {`그룹 ${contribution!.poolSize}명 중 ${contribution!.rank}위`}
                    </div>
                  </div>
                ) : (
                  <div style={{ display: "flex", fontSize: 28, color: MUTED, marginTop: 28 }}>
                    {`최근 ${contribution!.windowDays ?? 30}일 기록`}
                  </div>
                )}
              </div>
            ) : (
              <div style={{ display: "flex", fontSize: 30, color: MUTED, marginTop: 20 }}>
                아직 경기 기록이 부족해요
              </div>
            )}
          </div>
          <div style={{ display: "flex", flex: 1, justifyContent: "center", alignItems: "center" }}>
            {radar ? (
              <div style={{ position: "relative", display: "flex", width: RADAR_BOX, height: RADAR_BOX }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={dataUri(radar)} width={RADAR_BOX} height={RADAR_BOX} alt="" />
                {labels.map((l) => (
                  <div
                    key={l.label}
                    style={{
                      position: "absolute",
                      left: l.x,
                      top: l.y,
                      transform: "translate(-50%, -50%)",
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                    }}
                  >
                    <div style={{ display: "flex", fontSize: 24, fontWeight: 700, color: INK }}>
                      {l.label}
                    </div>
                    <div style={{ display: "flex", fontSize: 24, fontWeight: 700, color: ACCENT }}>
                      {l.score}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img src={dataUri(basketballSvg(240))} width={240} height={240} alt="" />
            )}
          </div>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ display: "flex", fontSize: 40, color: ACCENT, fontWeight: 700 }}>dn.gg</div>
          <div style={{ display: "flex", fontSize: 26, color: MUTED }}>
            {`dngg.one/player/${id}`}
          </div>
        </div>
      </div>
    ),
    { ...size, fonts },
  );
}
