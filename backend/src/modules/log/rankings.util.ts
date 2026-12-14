import {
  RankingAggRow,
  RankingGamesPlayed,
  RankingItem,
  RankingPlayer,
  RankingsResponse,
} from './rankings.types';
import {
  computeEfficiency,
  isScoringStat,
  roundEfficiency,
} from 'src/common/efficiency';
import { MatchRecord } from 'src/common/match-points';

// 득점 종합 항목의 가상 id (실제 logitem이 아니다)
const SCORING_ITEM_ID = -1;
const SCORING_ITEM_NAME = '득점';
const EFFICIENCY_ITEM_ID = -2;
const EFFICIENCY_ITEM_NAME = '공헌도(EFF)';
const MATCH_POINTS_ITEM_ID = -3;
const MATCH_POINTS_ITEM_NAME = '승점';

// 랭킹 목록에 노출하지 않는 항목. 득점 종합에는 포함된다.
const isHiddenItem = (name: string) => name.includes('자유투');

const perGame = (total: number, gamesPlayed: number) =>
  gamesPlayed > 0 ? total / gamesPlayed : 0;

interface ComputeInput {
  rows: RankingAggRow[];
  gamesPlayed: RankingGamesPlayed[];
  // 선수별 승·무·패/승점 (완료 경기 기준). 없으면 승점 항목을 만들지 않는다.
  matchRecords?: Map<number, MatchRecord>;
}

export function computeRankings(input: ComputeInput): RankingsResponse {
  const { rows, gamesPlayed, matchRecords } = input;

  const gamesByPlayer = new Map<number, number>();
  gamesPlayed.forEach((g) => gamesByPlayer.set(g.playerId, g.gamesPlayed));

  // 1) 항목별 랭킹 (숨김 항목 제외)
  const itemsById = new Map<number, RankingItem>();
  rows.forEach((r) => {
    if (isHiddenItem(r.logitemName)) return;

    let item = itemsById.get(r.logitemId);
    if (!item) {
      item = {
        id: r.logitemId,
        name: r.logitemName,
        value: r.logitemValue,
        players: [],
      };
      itemsById.set(r.logitemId, item);
    }
    const games = gamesByPlayer.get(r.playerId) ?? 0;
    item.players.push({
      playerId: r.playerId,
      playerName: r.playerName,
      number: r.backnumber,
      totalCount: r.count,
      avgPerGame: perGame(r.count, games),
      gamesPlayed: games,
    });
  });

  // 2) 득점 종합 — 숨김 항목(자유투)을 포함한 전체 valueSum
  const scoreByPlayer = new Map<
    number,
    { name: string; number: string | null; score: number }
  >();
  rows.forEach((r) => {
    const entry = scoreByPlayer.get(r.playerId) ?? {
      name: r.playerName,
      number: r.backnumber,
      score: 0,
    };
    if (isScoringStat(r.logitemName)) entry.score += r.valueSum;
    scoreByPlayer.set(r.playerId, entry);
  });

  const scoringPlayers: RankingPlayer[] = [];
  scoreByPlayer.forEach((entry, playerId) => {
    const games = gamesByPlayer.get(playerId) ?? 0;
    const avg = perGame(entry.score, games);
    scoringPlayers.push({
      playerId,
      playerName: entry.name,
      number: entry.number,
      // 화면은 totalCount/avgPerGame을 표시하고 정렬은 totalScore/avgScore를 쓴다
      totalCount: entry.score,
      avgPerGame: avg,
      gamesPlayed: games,
      totalScore: entry.score,
      avgScore: avg,
    });
  });

  const rankings = Array.from(itemsById.values());
  const hasScore = scoringPlayers.some((p) => (p.totalScore ?? 0) > 0);

  const rowsByPlayer = new Map<number, RankingAggRow[]>();
  rows.forEach((row) => {
    const playerRows = rowsByPlayer.get(row.playerId) ?? [];
    playerRows.push(row);
    rowsByPlayer.set(row.playerId, playerRows);
  });
  const efficiencyPlayers: RankingPlayer[] = [];
  rowsByPlayer.forEach((playerRows, playerId) => {
    const first = playerRows[0];
    const games = gamesByPlayer.get(playerId) ?? 0;
    const total = computeEfficiency(
      playerRows.map((row) => ({
        name: row.logitemName,
        count: row.count,
        valueSum: row.valueSum,
      })),
    );
    efficiencyPlayers.push({
      playerId,
      playerName: first.playerName,
      number: first.backnumber,
      totalCount: total,
      avgPerGame: games > 0 ? roundEfficiency(total / games) : 0,
      gamesPlayed: games,
    });
  });

  // 승점 — 출전 경기(실제 로그가 있는 완료 경기)의 승 3 · 무 2 · 패 1
  const matchPointPlayers: RankingPlayer[] = [];
  matchRecords?.forEach((record, playerId) => {
    const first = rowsByPlayer.get(playerId)?.[0];
    if (!first || record.games === 0) return; // 하드 삭제 선수 등 이름을 알 수 없는 경우
    matchPointPlayers.push({
      playerId,
      playerName: first.playerName,
      number: first.backnumber,
      totalCount: record.points,
      avgPerGame: roundEfficiency(record.points / record.games),
      gamesPlayed: record.games,
    });
  });

  const efficiencyItem: RankingItem[] =
    efficiencyPlayers.length > 0
      ? [
          {
            id: EFFICIENCY_ITEM_ID,
            name: EFFICIENCY_ITEM_NAME,
            value: 1,
            players: efficiencyPlayers,
          },
        ]
      : [];
  const matchPointsItem: RankingItem[] =
    matchPointPlayers.length > 0
      ? [
          {
            id: MATCH_POINTS_ITEM_ID,
            name: MATCH_POINTS_ITEM_NAME,
            value: 1,
            players: matchPointPlayers,
          },
        ]
      : [];
  const scoringItem: RankingItem[] = hasScore
    ? [
        {
          id: SCORING_ITEM_ID,
          name: SCORING_ITEM_NAME,
          value: 1,
          players: scoringPlayers,
        },
      ]
    : [];

  return {
    // 카드 순서: 승점 → 공헌도(EFF) → 득점 → 기록 항목들
    rankings: [
      ...matchPointsItem,
      ...efficiencyItem,
      ...scoringItem,
      ...rankings,
    ],
  };
}
