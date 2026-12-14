import { computeEfficiency, isBlockStat, isScoringStat } from './efficiency';

describe('computeEfficiency', () => {
  test('확정된 가중치로 EFF를 계산하고 턴오버·파울은 제외한다', () => {
    expect(
      computeEfficiency([
        { name: '2점', count: 3, valueSum: 6 },
        { name: '리바', count: 4, valueSum: 0 },
        { name: '어시스트', count: 2, valueSum: 0 },
        { name: '스틸', count: 1, valueSum: 0 },
        { name: '블록', count: 2, valueSum: 0 },
        { name: '파울', count: 3, valueSum: 0 },
        { name: '턴오버', count: 99, valueSum: 0 },
      ]),
    ).toBe(18.2);
  });

  test('블록과 블락을 모두 인식하되 임의의 부분 일치는 허용하지 않는다', () => {
    expect(isBlockStat('블록')).toBe(true);
    expect(isBlockStat('블락')).toBe(true);
    expect(isBlockStat('블록슛')).toBe(false);
  });

  test('기본 득점 항목만 득점으로 인식한다', () => {
    expect(isScoringStat('3점')).toBe(true);
    expect(isScoringStat('자유투1점')).toBe(true);
    expect(isScoringStat('보너스3점')).toBe(false);
  });
});
