import {
  buildGameResults,
  computeStreak,
  computeClutch,
  computeRecord,
  computeAverages,
  computeRecentForm,
  computeImpact,
  round1,
  computeContributions,
  computeAbility,
  computeChemistry,
  computeTeamImpact,
} from './team-impact.util';
import { GameRow, TeamAggRow, SelfAggRow } from './team-impact.types';

describe('buildGameResults', () => {
  const games: GameRow[] = [
    { gameId: 2, team: 'home', date: '2026-07-10' },
    { gameId: 1, team: 'away', date: '2026-07-08' },
  ];
  // game1: home=10, away(=내팀)=12 → 승. game2: home(=내팀)=8, away=8 → 무
  const teamAgg: TeamAggRow[] = [
    { gameId: 1, team: 'home', name: '2점', count: 5, valueSum: 10 },
    { gameId: 1, team: 'away', name: '2점', count: 6, valueSum: 12 },
    { gameId: 2, team: 'home', name: '2점', count: 4, valueSum: 8 },
    { gameId: 2, team: 'away', name: '2점', count: 4, valueSum: 8 },
  ];
  const selfAgg: SelfAggRow[] = [
    { gameId: 1, name: '2점', count: 2, valueSum: 4 },
    { gameId: 2, name: '3점', count: 1, valueSum: 3 },
  ];

  it('날짜 오름차순 정렬 + 내/상대 점수·승무패·본인득점 파생', () => {
    const results = buildGameResults(games, teamAgg, selfAgg);
    expect(results.map((r) => r.gameId)).toEqual([1, 2]); // 07-08 먼저
    expect(results[0]).toMatchObject({
      myScore: 12,
      oppScore: 10,
      result: 'W',
      myPoints: 4,
    });
    expect(results[1]).toMatchObject({
      myScore: 8,
      oppScore: 8,
      result: 'D',
      myPoints: 3,
    });
  });

  it('로케일 형식 날짜 문자열도 시간 순으로 정렬(사전식 아님)', () => {
    const g = [
      { gameId: 2, team: 'home', date: 'Fri Jul 10 2026 00:00:00 GMT+0900' },
      { gameId: 1, team: 'away', date: 'Wed Jul 08 2026 00:00:00 GMT+0900' },
    ] as any;
    const results = buildGameResults(g, [], []);
    expect(results.map((r) => r.gameId)).toEqual([1, 2]); // 07-08(Wed)이 07-10(Fri)보다 먼저
  });
});

describe('computeStreak', () => {
  it('최다 연승과 현재 연속(최신 기준)을 계산', () => {
    const mk = (result: 'W' | 'D' | 'L') => ({ result }) as any;
    // 시간순: W W L W W W
    const results = [mk('W'), mk('W'), mk('L'), mk('W'), mk('W'), mk('W')];
    expect(computeStreak(results)).toEqual({
      current: 3,
      currentType: 'W',
      best: 3,
    });
  });
  it('경기 없으면 0/null', () => {
    expect(computeStreak([])).toEqual({
      current: 0,
      currentType: null,
      best: 0,
    });
  });
});

describe('computeClutch', () => {
  it('5점차 이내 경기만 집계', () => {
    const mk = (margin: number, result: 'W' | 'D' | 'L') =>
      ({ margin, result }) as any;
    const results = [mk(3, 'W'), mk(-2, 'L'), mk(10, 'W'), mk(0, 'D')];
    // 접전: margin 3, -2, 0 → 3경기 (1승 1무 1패)
    expect(computeClutch(results)).toEqual({
      games: 3,
      wins: 1,
      draws: 1,
      losses: 1,
      winRate: 33,
    });
  });
});

describe('computeRecord', () => {
  it('승/무/패를 집계', () => {
    const mk = (result: 'W' | 'D' | 'L') => ({ result }) as any;
    expect(computeRecord([mk('W'), mk('W'), mk('D'), mk('L')])).toEqual({
      wins: 2,
      draws: 1,
      losses: 1,
    });
  });
});

describe('computeAverages', () => {
  it('내/상대 점수 평균과 마진을 소수 1자리로', () => {
    const mk = (myScore: number, oppScore: number) =>
      ({ myScore, oppScore }) as any;
    // (10+15)/2=12.5, (8+9)/2=8.5, margin (2+6)/2=4
    expect(computeAverages([mk(10, 8), mk(15, 9)])).toEqual({
      avgTeamScore: 12.5,
      avgOpponentScore: 8.5,
      avgMargin: 4,
    });
  });
  it('경기 없으면 0', () => {
    expect(computeAverages([])).toEqual({
      avgTeamScore: 0,
      avgOpponentScore: 0,
      avgMargin: 0,
    });
  });
});

describe('computeRecentForm', () => {
  it('최근 10경기만, 오래된→최신 순 유지', () => {
    const mk = (result: 'W' | 'D' | 'L') => ({ result }) as any;
    const results = Array.from({ length: 12 }, (_, i) => mk(i < 6 ? 'L' : 'W'));
    const form = computeRecentForm(results);
    expect(form).toHaveLength(10);
    expect(form).toEqual(['L', 'L', 'L', 'L', 'W', 'W', 'W', 'W', 'W', 'W']);
  });
});

describe('computeImpact', () => {
  it('승리/패배 경기 평균 개인 득점, 무는 제외', () => {
    const mk = (result: 'W' | 'D' | 'L', myPoints: number) =>
      ({ result, myPoints }) as any;
    const out = computeImpact([
      mk('W', 10),
      mk('W', 20),
      mk('L', 4),
      mk('D', 99),
    ]);
    expect(out).toEqual({ avgPointsInWins: 15, avgPointsInLosses: 4 });
  });
  it('승리 경기 없으면 null', () => {
    const mk = (result: 'W' | 'D' | 'L', myPoints: number) =>
      ({ result, myPoints }) as any;
    expect(computeImpact([mk('L', 5)]).avgPointsInWins).toBeNull();
  });
});

describe('round1', () => {
  it('소수 1자리 반올림', () => {
    expect(round1(4.44)).toBe(4.4);
    expect(round1(4.46)).toBe(4.5);
  });
});

describe('computeContributions', () => {
  const games = [
    { gameId: 1, team: 'home' as const, date: '2026-07-08' },
    { gameId: 2, team: 'away' as const, date: '2026-07-10' },
  ];
  // 내 팀: g1=home, g2=away. 다른 팀 로그는 분모에서 제외돼야 한다.
  const teamAgg = [
    { gameId: 1, team: 'home', name: '2점', count: 10, valueSum: 20 },
    { gameId: 1, team: 'away', name: '2점', count: 99, valueSum: 198 }, // 무시
    { gameId: 1, team: 'home', name: '어시', count: 4, valueSum: 0 },
    { gameId: 2, team: 'away', name: '어시', count: 6, valueSum: 0 },
  ];
  const selfAgg = [
    { gameId: 1, name: '2점', count: 3, valueSum: 6 },
    { gameId: 1, name: '어시', count: 2, valueSum: 0 },
    { gameId: 2, name: '어시', count: 3, valueSum: 0 },
  ];

  it('내 팀 합 대비 본인 비중 + 카테고리 present 판정', () => {
    const out = computeContributions(
      games as any,
      teamAgg as any,
      selfAgg as any,
    );
    const scoring = out.find((c) => c.key === 'scoring')!;
    const assist = out.find((c) => c.key === 'assist')!;
    const rebound = out.find((c) => c.key === 'rebound')!;
    // 득점: 본인 6 / 내팀(g1 home) 20 = 30%
    expect(scoring).toMatchObject({ share: 30, present: true });
    // 어시: 본인 5 / 내팀(g1 home 4 + g2 away 6 = 10) = 50%
    expect(assist).toMatchObject({ share: 50, present: true });
    // 리바: 로그에 전혀 없음 → present false, share null
    expect(rebound).toMatchObject({ share: null, present: false });
  });

  it('수비(스틸+블록) 기여도 집계', () => {
    const g = [{ gameId: 1, team: 'home' as const, date: '2026-07-08' }];
    const team = [
      { gameId: 1, team: 'home', name: '스틸', count: 6, valueSum: 0 },
      { gameId: 1, team: 'home', name: '블록', count: 4, valueSum: 0 },
    ];
    const self = [
      { gameId: 1, name: '스틸', count: 3, valueSum: 0 },
      { gameId: 1, name: '블록', count: 2, valueSum: 0 },
    ];
    const out = computeContributions(g as any, team as any, self as any);
    const defense = out.find((c) => c.key === 'defense')!;
    // 본인 5 / 팀 10 = 50%
    expect(defense).toMatchObject({ share: 50, present: true });
  });
});

describe('computeAbility', () => {
  const selfAgg = [
    { gameId: 1, name: '3점', count: 2, valueSum: 6 },
    { gameId: 1, name: '리바', count: 3, valueSum: 0 },
    { gameId: 1, name: '어시', count: 4, valueSum: 0 },
    { gameId: 1, name: '스틸', count: 1, valueSum: 0 },
    { gameId: 1, name: '턴오버', count: 2, valueSum: 0 },
  ];

  it('가중 EFF를 계산하고 턴오버는 EFF에서 제외하되 AST/TO에는 사용한다', () => {
    const out = computeAbility(selfAgg as any, 1);
    // 6 + 리바 3*0.8 + 어시 4*1.5 + 스틸 1*2 = 16.4 (턴오버 제외)
    expect(out.effPerGame).toBe(16.4);
    expect(out.astCount).toBe(4);
    expect(out.toCount).toBe(2);
    expect(out.astToRatio).toBe(2);
  });

  it('턴오버 0이면 AST/TO는 null', () => {
    const out = computeAbility(
      [{ gameId: 1, name: '어시', count: 3, valueSum: 0 }] as any,
      1,
    );
    expect(out.astToRatio).toBeNull();
    expect(out.astCount).toBe(3);
  });
});

describe('computeChemistry', () => {
  const games = [
    { gameId: 1, team: 'home' as const, date: '2026-07-01' },
    { gameId: 2, team: 'home' as const, date: '2026-07-02' },
    { gameId: 3, team: 'home' as const, date: '2026-07-03' },
  ];
  const results = [
    { gameId: 1, result: 'W' },
    { gameId: 2, result: 'W' },
    { gameId: 3, result: 'L' },
  ] as any;
  // 동료 10(같은 팀 home 3경기: 2승 1패), 동료 20(상대 팀이라 제외), 동료 30(2경기 → 최소치 미달)
  const roster = [
    { gameId: 1, team: 'home', playerId: 10, name: '김철수' },
    { gameId: 2, team: 'home', playerId: 10, name: '김철수' },
    { gameId: 3, team: 'home', playerId: 10, name: '김철수' },
    { gameId: 1, team: 'away', playerId: 20, name: '상대편' },
    { gameId: 1, team: 'home', playerId: 30, name: '박민수' },
    { gameId: 2, team: 'home', playerId: 30, name: '박민수' },
  ];

  it('같은 팀 3경기 이상만, 승률 내림차순 상위 N', () => {
    const out = computeChemistry(games as any, results, roster as any);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({
      playerId: 10,
      name: '김철수',
      games: 3,
      wins: 2,
      losses: 1,
      winRate: 67,
    });
  });
});

describe('computeTeamImpact', () => {
  it('완료 경기 없으면 hasData=false, winRate=null', () => {
    const out = computeTeamImpact({
      games: [],
      teamAgg: [],
      selfAgg: [],
      roster: [],
      targetPlayerId: 5,
      groupId: 7,
    });
    expect(out).toMatchObject({
      playerId: 5,
      groupId: 7,
      finishedGames: 0,
      hasData: false,
      winRate: null,
    });
    expect(out.bestTeammates).toEqual([]);
  });

  it('완료 경기가 있으면 승률·전적·케미를 조립하고 결과 없는 로스터 행은 스킵', () => {
    const games = [
      { gameId: 1, team: 'home' as const, date: '2026-07-01' },
      { gameId: 2, team: 'home' as const, date: '2026-07-02' },
      { gameId: 3, team: 'home' as const, date: '2026-07-03' },
    ];
    // g1: home 20 > away 10 승, g2: home 15 > away 12 승, g3: home 8 < away 14 패
    const teamAgg = [
      { gameId: 1, team: 'home', name: '2점', count: 10, valueSum: 20 },
      { gameId: 1, team: 'away', name: '2점', count: 5, valueSum: 10 },
      { gameId: 2, team: 'home', name: '2점', count: 7, valueSum: 15 },
      { gameId: 2, team: 'away', name: '2점', count: 6, valueSum: 12 },
      { gameId: 3, team: 'home', name: '2점', count: 4, valueSum: 8 },
      { gameId: 3, team: 'away', name: '2점', count: 7, valueSum: 14 },
    ];
    const selfAgg = [{ gameId: 1, name: '2점', count: 3, valueSum: 6 }];
    const roster = [
      { gameId: 1, team: 'home', playerId: 10, name: '김철수' },
      { gameId: 2, team: 'home', playerId: 10, name: '김철수' },
      { gameId: 3, team: 'home', playerId: 10, name: '김철수' },
      { gameId: 99, team: 'home', playerId: 10, name: '김철수' }, // results/games에 없음 → 스킵
    ];
    const out = computeTeamImpact({
      games: games as any,
      teamAgg: teamAgg as any,
      selfAgg: selfAgg as any,
      roster: roster as any,
      targetPlayerId: 5,
      groupId: 7,
    });
    expect(out.finishedGames).toBe(3);
    expect(out.hasData).toBe(true);
    expect(out.record).toEqual({ wins: 2, draws: 0, losses: 1 });
    expect(out.winRate).toBe(67);
    expect(out.matchPoints).toBe(7); // 승 3 x 2 + 패 1
    expect(out.matchPointsPerGame).toBe(2.3);
    expect(out.bestTeammates).toHaveLength(1);
    expect(out.bestTeammates[0]).toMatchObject({
      playerId: 10,
      games: 3,
      wins: 2,
      losses: 1,
    });
    // 경기별 결과는 최신순
    expect(out.games.map((g) => g.gameId)).toEqual([3, 2, 1]);
    expect(out.games[0]).toEqual({
      gameId: 3,
      date: '2026-07-03',
      team: 'home',
      result: 'L',
      myScore: 8,
      oppScore: 14,
      myPoints: 0,
    });
    expect(out.games[2].myPoints).toBe(6);
  });
});

describe('computeContributions (커스텀 그룹)', () => {
  it('농구 항목이 없으면 우리 팀 기록이 많은 항목 상위 4개의 비중을 낸다', () => {
    const games: GameRow[] = [{ gameId: 1, team: 'home', date: '2026-07-01' }];
    const teamAgg: TeamAggRow[] = [
      { gameId: 1, team: 'home', name: '킥', count: 10, valueSum: 10 },
      { gameId: 1, team: 'home', name: '펀치', count: 8, valueSum: 8 },
      { gameId: 1, team: 'home', name: '잡기', count: 6, valueSum: 6 },
      { gameId: 1, team: 'home', name: '던지기', count: 4, valueSum: 4 },
      { gameId: 1, team: 'home', name: '구르기', count: 2, valueSum: 2 },
      { gameId: 1, team: 'away', name: '구르기', count: 50, valueSum: 50 },
    ];
    const selfAgg: SelfAggRow[] = [
      { gameId: 1, name: '킥', count: 4, valueSum: 4 },
      { gameId: 1, name: '잡기', count: 3, valueSum: 3 },
    ];
    const out = computeContributions(games, teamAgg, selfAgg);
    expect(out).toEqual([
      { key: 'item:킥', label: '킥', share: 40, present: true },
      { key: 'item:펀치', label: '펀치', share: 0, present: true },
      { key: 'item:잡기', label: '잡기', share: 50, present: true },
      { key: 'item:던지기', label: '던지기', share: 0, present: true },
    ]);
  });
});
