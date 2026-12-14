export interface EfficiencyLog {
  name: string;
  count: number;
  value: number;
}

const normalize = (name: string) => name.trim().replace(/\s+/g, "");
const isScoring = (name: string) =>
  /^(2점|3점|자유투(?:1점|2점)?)$/.test(normalize(name));

export const roundEfficiency = (value: number) =>
  Math.round((value + Number.EPSILON) * 10) / 10;

export function computeEfficiency(logs: EfficiencyLog[]): number {
  let efficiency = 0;
  logs.forEach(({ name, count, value }) => {
    const normalized = normalize(name);
    if (isScoring(name)) efficiency += count * value;
    else if (["리바", "리바운드"].includes(normalized))
      efficiency += count * 0.8;
    else if (["어시", "어시스트"].includes(normalized))
      efficiency += count * 1.5;
    else if (normalized === "스틸") efficiency += count * 2;
    else if (["블록", "블락"].includes(normalized)) efficiency += count * 2;
    else if (normalized === "파울") efficiency -= count;
  });
  return roundEfficiency(efficiency);
}
