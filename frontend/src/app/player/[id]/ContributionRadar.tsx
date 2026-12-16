"use client";

import { ContributionAxis } from "./types";
import { ACCENT } from "./styles/ReportStyles";

const GRID = "#e2e8f0";
const W = 320;
const H = 300;
const CX = 160;
const CY = 150;
const R = 100;

// 점수는 40~99 범위라 30을 바닥으로 잡아야 차이가 보인다.
const frac = (score: number) => Math.max(0.05, Math.min(1, (score - 30) / 70));

export default function ContributionRadar({ axes }: { axes: ContributionAxis[] }) {
  const n = axes.length;
  const point = (i: number, f: number): [number, number] => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    return [CX + R * f * Math.cos(a), CY + R * f * Math.sin(a)];
  };
  const poly = (fs: number[]) =>
    fs.map((f, i) => point(i, f).map((v) => v.toFixed(1)).join(",")).join(" ");
  const ring = (f: number) => poly(axes.map(() => f));

  const data = poly(axes.map((a) => (a.score === null ? 0.05 : frac(a.score))));
  const hasAvg = axes.some((a) => a.groupAvgScore !== null);
  const avg = poly(axes.map((a) => frac(a.groupAvgScore ?? 70)));

  const ariaLabel = axes
    .map((a) => `${a.label} ${a.score ?? "기록 없음"}`)
    .join(", ");

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      width="100%"
      style={{ maxWidth: W, display: "block", margin: "14px auto 0" }}
      role="img"
      aria-label={`팀 공헌 지수: ${ariaLabel}`}
    >
      <g aria-hidden="true">
        <polygon points={ring(1)} fill="#f1f5f9" stroke={GRID} />
        {[0.75, 0.5, 0.25].map((f) => (
          <polygon key={f} points={ring(f)} fill="none" stroke={GRID} />
        ))}
        {axes.map((_, i) => {
          const [x, y] = point(i, 1);
          return <line key={i} x1={CX} y1={CY} x2={x} y2={y} stroke={GRID} />;
        })}
        {hasAvg && (
          <polygon
            points={avg}
            fill="none"
            stroke="#94a3b8"
            strokeWidth={1.5}
            strokeDasharray="4 4"
          />
        )}
        <polygon
          points={data}
          fill={ACCENT}
          fillOpacity={0.22}
          stroke={ACCENT}
          strokeWidth={2.5}
          strokeLinejoin="round"
        />
        {axes.map((a, i) => {
          const [x, y] = point(i, 1.3);
          return (
            <text key={a.key} x={x} y={y} textAnchor="middle">
              <tspan x={x} dy={-4} fontSize={12} fill="#475569">
                {a.label}
              </tspan>
              <tspan x={x} dy={18} fontSize={16} fontWeight={900} fill="#0f172a">
                {a.score ?? "—"}
              </tspan>
            </text>
          );
        })}
      </g>
    </svg>
  );
}
