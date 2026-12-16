import {
  buildPlayedGames,
  computeChemistryLift,
  computeContribution,
  toDisplayScore,
} from './contribution.util';
import { GroupParticipantRow } from './contribution.types';
import { TeamAggRow } from './team-impact.types';

// 경기마다 home/away 스코어를 만든다.
const score = (gameId: number, home: number, away: number): TeamAggRow[] => [
  { gameId, team: 'home', name: '2점', count: home / 2, valueSum: home },
  { gameId, team: 'away', name: '2점', count: away / 2, valueSum: away },
];
const p = (
  gameId: number,
  playerId: number,
  team: string,
  date = `2026-12-${String(gameId).padStart(2, '0')}`,
): GroupParticipantRow => ({ gameId, playerId, team, date });

describe('toDisplayScore', () => {
  it('백분위 0~100을 40~99로 환산한다', () => {
    expect(toDisplayScore(0)).toBe(40);
    expect(toDisplayScore(100)).toBe(99);
    expect(toDisplayScore(50)).toBe(70);
  });
});

describe('buildPlayedGames', () => {
  it('선수별 결과·마진을 날짜순으로 만들고 home/away 외 팀과 중복 행은 버린다', () => {
    const played = buildPlayedGames(
      [p(2, 1, 'home'), p(1, 1, 'away'), p(1, 1, 'away'), p(3, 1, 'bench')],
      [...score(1, 10, 20), ...score(2, 12, 10)],
    );
    const games = played.get(1)!;
    expect(games.map((g) => g.gameId)).toEqual([1, 2]);
    expect(games[0]).toMatchObject({ result: 'W', margin: 10 }); // away 20 : home 10
    expect(games[1]).toMatchObject({ result: 'W', margin: 2 });
  });
});

describe('computeChemistryLift', () => {
  it('3경기 이상 함께 뛴 동료의 (함께 승률 − 전체 승률) 평균을 %p로 낸다', () => {
    // 선수 1과 2는 게임 1~3을 같은 팀(home)으로 뛰어 모두 이김.
    // 선수 2는 게임 4를 혼자 away로 뛰어 짐 → 전체 승률 75%.
    const participants = [1, 2, 3].flatMap((g) => [
      p(g, 1, 'home'),
      p(g, 2, 'home'),
    ]);
    participants.push(p(4, 2, 'away'));
    const agg = [
      ...score(1, 10, 0),
      ...score(2, 10, 0),
      ...score(3, 10, 0),
      ...score(4, 10, 0),
    ];
    const played = buildPlayedGames(participants, agg);
    expect(computeChemistryLift(1, played)).toBe(25);
  });

  it('조건을 채우는 동료가 없으면 null', () => {
    const played = buildPlayedGames(
      [p(1, 1, 'home'), p(1, 2, 'home')],
      score(1, 10, 0),
    );
    expect(computeChemistryLift(1, played)).toBeNull();
  });
});

describe('computeContribution', () => {
  // 선수 1: 3경기 모두 이김(홈). 선수 2: 3경기 모두 짐(어웨이). 선수 3: 1경기만 뛰고 짐.
  const participants = [
    p(1, 1, 'home'),
    p(2, 1, 'home'),
    p(3, 1, 'home'),
    p(1, 2, 'away'),
    p(2, 2, 'away'),
    p(3, 2, 'away'),
    p(3, 3, 'away'),
  ];
  const agg = [...score(1, 20, 18), ...score(2, 30, 10), ...score(3, 16, 12)];

  it('6축을 고정 순서로 돌려주고 출석·순위를 계산한다', () => {
    const r = computeContribution({
      participants,
      teamAgg: agg,
      targetPlayerId: 1,
      groupId: 7,
    });
    expect(r.hasData).toBe(true);
    expect(r.poolSize).toBe(3);
    expect(r.axes.map((a) => a.key)).toEqual([
      'win',
      'clutch',
      'margin',
      'momentum',
      'chemistry',
      'attendance',
    ]);
    expect(r.attendance).toEqual({ played: 3, total: 3 });
    expect(r.rank).toBe(1);
    const win = r.axes.find((a) => a.key === 'win')!;
    expect(win.raw).toBe(3); // 전승 = 경기당 승점 3
    expect(win.score).toBeGreaterThan(win.groupAvgScore!);
    // 접전(5점 차 이내): 게임 1(2점 차)·게임 3(4점 차) 모두 승리
    expect(r.axes.find((a) => a.key === 'clutch')!.raw).toBe(1);
  });

  it('값이 없는 축(케미)은 점수가 null이고 OVR은 나머지 축 평균이다', () => {
    const r = computeContribution({
      participants,
      teamAgg: agg,
      targetPlayerId: 3,
      groupId: 7,
    });
    const chem = r.axes.find((a) => a.key === 'chemistry')!;
    expect(chem.score).toBeNull();
    const scored = r.axes
      .filter((a) => a.score !== null)
      .map((a) => a.score as number);
    expect(r.ovr).toBe(
      Math.round(scored.reduce((s, v) => s + v, 0) / scored.length),
    );
    expect(r.attendance).toEqual({ played: 1, total: 3 });
  });

  it('출전 기록이 없으면 hasData=false, 점수·순위 없음', () => {
    const r = computeContribution({
      participants,
      teamAgg: agg,
      targetPlayerId: 99,
      groupId: 7,
    });
    expect(r.hasData).toBe(false);
    expect(r.ovr).toBeNull();
    expect(r.rank).toBeNull();
    expect(r.axes.every((a) => a.score === null)).toBe(true);
  });

  it('비교 대상이 혼자면 점수를 매기지 않는다', () => {
    const r = computeContribution({
      participants: [p(1, 1, 'home')],
      teamAgg: score(1, 10, 0),
      targetPlayerId: 1,
      groupId: 7,
    });
    expect(r.hasData).toBe(true);
    expect(r.ovr).toBeNull();
    expect(r.axes.every((a) => a.score === null)).toBe(true);
  });
});
