import {
  aggregateMatchRecords,
  computeMatchPoints,
  matchResult,
} from './match-points';

describe('match-points', () => {
  test('승 3점, 무 2점, 패 1점으로 계산한다', () => {
    expect(computeMatchPoints({ wins: 2, draws: 1, losses: 3 })).toBe(11);
    expect(computeMatchPoints({ wins: 0, draws: 0, losses: 0 })).toBe(0);
  });

  test('스코어로 승·무·패를 판정한다', () => {
    expect(matchResult(10, 8)).toBe('W');
    expect(matchResult(8, 8)).toBe('D');
    expect(matchResult(6, 8)).toBe('L');
  });

  test('선수별 승·무·패와 승점을 집계한다', () => {
    const records = aggregateMatchRecords(
      [
        { gameId: 1, team: 'home', score: 10 },
        { gameId: 1, team: 'away', score: 8 },
        { gameId: 2, team: 'home', score: 5 },
        { gameId: 2, team: 'away', score: 5 },
        // 상대 팀 기록이 없는 경기 → 0점으로 간주
        { gameId: 3, team: 'home', score: 0 },
      ],
      [
        { gameId: 1, playerId: 100, team: 'home' },
        { gameId: 1, playerId: 200, team: 'away' },
        { gameId: 2, playerId: 100, team: 'home' },
        { gameId: 2, playerId: 200, team: 'away' },
        { gameId: 3, playerId: 200, team: 'away' },
        // 중복 행과 판정 불가 팀은 무시
        { gameId: 1, playerId: 100, team: 'home' },
        { gameId: 2, playerId: 300, team: 'bench' },
      ],
    );

    expect(records.get(100)).toEqual({
      games: 2,
      wins: 1,
      draws: 1,
      losses: 0,
      points: 5,
    });
    expect(records.get(200)).toEqual({
      games: 3,
      wins: 0,
      draws: 2,
      losses: 1,
      points: 5,
    });
    expect(records.has(300)).toBe(false);
  });
});
