export interface EfficiencyStat {
  name: string;
  count: number;
  valueSum: number;
}

const normalize = (name: string) => name.trim().replace(/\s+/g, '');

export const isScoringStat = (name: string): boolean =>
  /^(2점|3점|자유투(?:1점|2점)?)$/.test(normalize(name));

export const isReboundStat = (name: string): boolean =>
  ['리바', '리바운드'].includes(normalize(name));

export const isAssistStat = (name: string): boolean =>
  ['어시', '어시스트'].includes(normalize(name));

export const isStealStat = (name: string): boolean =>
  normalize(name) === '스틸';

export const isBlockStat = (name: string): boolean =>
  ['블록', '블락'].includes(normalize(name));

export const isFoulStat = (name: string): boolean => normalize(name) === '파울';

export const roundEfficiency = (value: number): number =>
  Math.round((value + Number.EPSILON) * 10) / 10;

export function computeEfficiency(stats: EfficiencyStat[]): number {
  let efficiency = 0;

  stats.forEach(({ name, count, valueSum }) => {
    if (isScoringStat(name)) efficiency += valueSum;
    else if (isReboundStat(name)) efficiency += count * 0.8;
    else if (isAssistStat(name)) efficiency += count * 1.5;
    else if (isStealStat(name)) efficiency += count * 2;
    else if (isBlockStat(name)) efficiency += count * 2;
    else if (isFoulStat(name)) efficiency -= count;
  });

  return roundEfficiency(efficiency);
}
