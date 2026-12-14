import { computeRankings } from './rankings.util';
import { RankingAggRow } from './rankings.types';

const row = (over: Partial<RankingAggRow>): RankingAggRow => ({
  playerId: 1,
  playerName: '선수1',
  backnumber: '7',
  logitemId: 1,
  logitemName: '3점',
  logitemValue: 3,
  count: 2,
  valueSum: 6,
  ...over,
});

describe('computeRankings', () => {
  test('승점 항목을 맨 앞에 만들고 경기당 평균을 계산한다', () => {
    const result = computeRankings({
      rows: [
        row({}),
        row({ playerId: 2, playerName: '선수2', count: 1, valueSum: 3 }),
      ],
      gamesPlayed: [
        { playerId: 1, gamesPlayed: 3 },
        { playerId: 2, gamesPlayed: 1 },
      ],
      matchRecords: new Map([
        [1, { games: 3, wins: 1, draws: 1, losses: 1, points: 6 }],
        [2, { games: 1, wins: 0, draws: 0, losses: 1, points: 1 }],
        // 이름을 알 수 없는 선수(하드 삭제)는 제외
        [9, { games: 1, wins: 1, draws: 0, losses: 0, points: 3 }],
      ]),
    });

    expect(result.rankings.map((r) => r.name).slice(0, 3)).toEqual([
      '승점',
      '공헌도(EFF)',
      '득점',
    ]);
    const points = result.rankings.find((r) => r.name === '승점')!;
    expect(points.id).toBe(-3);
    expect(points.players).toHaveLength(2);
    expect(points.players.find((p) => p.playerId === 1)).toMatchObject({
      totalCount: 6,
      avgPerGame: 2,
      gamesPlayed: 3,
      playerName: '선수1',
    });
  });

  test('승점 집계가 없으면 승점 항목을 만들지 않는다', () => {
    const result = computeRankings({ rows: [row({})], gamesPlayed: [] });

    expect(result.rankings.some((r) => r.name === '승점')).toBe(false);
  });

  test('기록 항목별로 선수 집계를 만든다', () => {
    const result = computeRankings({
      rows: [
        row({}),
        row({ playerId: 2, playerName: '선수2', count: 1, valueSum: 3 }),
      ],
      gamesPlayed: [
        { playerId: 1, gamesPlayed: 2 },
        { playerId: 2, gamesPlayed: 1 },
      ],
    });

    const threePoint = result.rankings.find((r) => r.name === '3점');
    expect(threePoint).toBeDefined();
    expect(threePoint!.id).toBe(1);
    expect(threePoint!.value).toBe(3);
    expect(threePoint!.players).toHaveLength(2);

    const p1 = threePoint!.players.find((p) => p.playerId === 1)!;
    expect(p1.totalCount).toBe(2);
    expect(p1.gamesPlayed).toBe(2);
    expect(p1.avgPerGame).toBe(1);
    expect(p1.number).toBe('7');
  });

  test('출전 경기가 0이면 평균은 0이다 (0으로 나누지 않는다)', () => {
    const result = computeRankings({
      rows: [row({})],
      gamesPlayed: [],
    });

    const threePoint = result.rankings.find((r) => r.name === '3점')!;
    expect(threePoint.players[0].gamesPlayed).toBe(0);
    expect(threePoint.players[0].avgPerGame).toBe(0);
  });

  test("이름에 '자유투'가 든 항목은 랭킹 목록에서 숨긴다", () => {
    const result = computeRankings({
      rows: [
        row({}),
        row({
          logitemId: 5,
          logitemName: '자유투1점',
          logitemValue: 1,
          count: 4,
          valueSum: 4,
        }),
      ],
      gamesPlayed: [{ playerId: 1, gamesPlayed: 2 }],
    });

    expect(result.rankings.some((r) => r.name.includes('자유투'))).toBe(false);
  });

  test('득점 종합은 자유투를 포함한 전체 valueSum으로 계산한다', () => {
    const result = computeRankings({
      rows: [
        row({}), // 3점 x2 = 6점
        row({
          logitemId: 5,
          logitemName: '자유투1점',
          logitemValue: 1,
          count: 4,
          valueSum: 4,
        }),
        row({
          logitemId: 6,
          logitemName: '자유투2점',
          logitemValue: 2,
          count: 1,
          valueSum: 2,
        }),
      ],
      gamesPlayed: [{ playerId: 1, gamesPlayed: 2 }],
    });

    const scoring = result.rankings.find((r) => r.name === '득점')!;
    expect(scoring.id).toBe(-1);
    const p1 = scoring.players[0];
    expect(p1.totalScore).toBe(12); // 6 + 4 + 2
    expect(p1.totalCount).toBe(12); // 화면은 totalCount를 표시한다
    expect(p1.avgScore).toBe(6);
    expect(p1.avgPerGame).toBe(6);
  });

  test('승점 집계가 없으면 공헌도, 득점 종합 순으로 맨 앞에 넣는다', () => {
    const result = computeRankings({
      rows: [row({})],
      gamesPlayed: [{ playerId: 1, gamesPlayed: 2 }],
    });

    expect(result.rankings[0].name).toBe('공헌도(EFF)');
    expect(result.rankings[1].name).toBe('득점');
  });

  test('공헌도는 가중 EFF 총합과 로그가 있는 완료 경기당 평균을 계산한다', () => {
    const result = computeRankings({
      rows: [
        row({ count: 2, valueSum: 6 }),
        row({
          logitemId: 2,
          logitemName: '리바',
          logitemValue: 0,
          count: 3,
          valueSum: 0,
        }),
        row({
          logitemId: 3,
          logitemName: '어시',
          logitemValue: 0,
          count: 2,
          valueSum: 0,
        }),
        row({
          logitemId: 4,
          logitemName: '파울',
          logitemValue: 0,
          count: 1,
          valueSum: 0,
        }),
      ],
      gamesPlayed: [{ playerId: 1, gamesPlayed: 2 }],
    });

    const efficiency = result.rankings.find((r) => r.name === '공헌도(EFF)')!;
    expect(efficiency.id).toBe(-2);
    expect(efficiency.players[0]).toMatchObject({
      totalCount: 10.4,
      avgPerGame: 5.2,
      gamesPlayed: 2,
    });
  });

  test('실제 로그가 있으면 EFF가 0이거나 음수인 선수도 랭킹에 포함한다', () => {
    const result = computeRankings({
      rows: [
        row({
          playerId: 1,
          logitemId: 5,
          logitemName: '턴오버',
          logitemValue: 0,
          count: 2,
          valueSum: 0,
        }),
        row({
          playerId: 2,
          playerName: '선수2',
          logitemId: 6,
          logitemName: '파울',
          logitemValue: 0,
          count: 2,
          valueSum: 0,
        }),
      ],
      gamesPlayed: [
        { playerId: 1, gamesPlayed: 1 },
        { playerId: 2, gamesPlayed: 1 },
      ],
    });

    const players = result.rankings.find(
      (ranking) => ranking.name === '공헌도(EFF)',
    )!.players;
    expect(players).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ playerId: 1, totalCount: 0 }),
        expect.objectContaining({ playerId: 2, totalCount: -2 }),
      ]),
    );
  });

  test('아무도 득점이 없으면 득점 종합 항목을 넣지 않는다', () => {
    const result = computeRankings({
      rows: [
        row({
          logitemId: 2,
          logitemName: '리바',
          logitemValue: 0,
          count: 5,
          valueSum: 0,
        }),
      ],
      gamesPlayed: [{ playerId: 1, gamesPlayed: 2 }],
    });

    expect(result.rankings.some((r) => r.name === '득점')).toBe(false);
    expect(result.rankings).toHaveLength(2);
    expect(
      result.rankings.find((r) => r.name === '공헌도(EFF)')!.players[0]
        .totalCount,
    ).toBe(4);
  });

  test('로그가 없으면 빈 목록을 반환한다', () => {
    const result = computeRankings({ rows: [], gamesPlayed: [] });

    expect(result.rankings).toEqual([]);
  });
});
