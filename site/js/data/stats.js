// 통계 계산 (순수 함수: 화면과 저장 방식에 상관없이 같은 결과)
// 서브 성공률   = 코트 안에 들어간 서브 ÷ 전체 서브
// 목적타 성공률 = 목표 구역에 들어간 서브 ÷ 전체 서브   (감독님 결정: 분모는 전체 서브)
import { addDays, addMonths, monthOf, weekStart, todayKST } from '../lib/dates.js';
import { zoneOf } from '../lib/court.js';
import { groupBy, callName, josa, seededPick } from '../lib/util.js';

export const PERIODS = [
  { id: 'day', label: '날짜별' },
  { id: 'week', label: '주간' },
  { id: 'month', label: '월별' },
  { id: 'all', label: '누적' },
];

/** 기간의 시작/끝 날짜 (끝 포함) */
export function periodRange(period, anchor) {
  if (period === 'day') return { from: anchor, to: anchor };
  if (period === 'week') {
    const from = weekStart(anchor);
    return { from, to: addDays(from, 6) };
  }
  if (period === 'month') {
    const m = monthOf(anchor);
    const from = `${m}-01`;
    const to = addDays(`${addMonths(m, 1)}-01`, -1);
    return { from, to };
  }
  return { from: '0000-01-01', to: '9999-12-31' };
}

/** 기준 날짜를 한 칸 앞/뒤로 */
export function shiftAnchor(period, anchor, step) {
  if (period === 'day') return addDays(anchor, step);
  if (period === 'week') return addDays(weekStart(anchor), step * 7);
  if (period === 'month') return `${addMonths(monthOf(anchor), step)}-01`;
  return anchor;
}

export const liveServes = (serves) => serves.filter((s) => !s.deleted_at);

export function inPeriod(rows, period, anchor, dateKey = 'practice_date') {
  if (period === 'all') return rows;
  const { from, to } = periodRange(period, anchor);
  return rows.filter((r) => r[dateKey] >= from && r[dateKey] <= to);
}

/** 서브 한 개가 목적타 적중인지 (DB의 on_target과 같은 규칙) */
export function isOnTarget(s) {
  if (typeof s.on_target === 'boolean') return s.on_target;
  return s.result === 'in' && s.target_zone != null && zoneOf(s.land_x, s.land_y) === s.target_zone;
}

export function landZone(s) {
  if (s.land_zone != null) return s.land_zone;
  return s.result === 'in' ? zoneOf(s.land_x, s.land_y) : null;
}

/** 기본 요약 */
export function summarize(serves) {
  let n = 0;
  let inCount = 0;
  let out = 0;
  let net = 0;
  let hit = 0;
  for (const s of serves) {
    n += 1;
    if (s.result === 'in') inCount += 1;
    else if (s.result === 'out') out += 1;
    else if (s.result === 'net') net += 1;
    if (isOnTarget(s)) hit += 1;
  }
  return {
    n,
    inCount,
    out,
    net,
    miss: out + net,
    hit,
    inRate: n ? inCount / n : null,
    hitRate: n ? hit / n : null,
  };
}

/** 목표 구역별: 그 구역을 노린 서브가 몇 개였고 몇 개가 들어갔는지 */
export function byTargetZone(serves) {
  const rows = Array.from({ length: 9 }, (_, i) => ({ zone: i + 1, n: 0, hit: 0, inCount: 0 }));
  for (const s of serves) {
    if (!s.target_zone) continue;
    const r = rows[s.target_zone - 1];
    r.n += 1;
    if (s.result === 'in') r.inCount += 1;
    if (isOnTarget(s)) r.hit += 1;
  }
  return rows.map((r) => ({ ...r, hitRate: r.n ? r.hit / r.n : null, inRate: r.n ? r.inCount / r.n : null }));
}

/** 날짜별 추이 */
export function byDay(serves) {
  const groups = groupBy(serves, (s) => s.practice_date);
  return [...groups.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([date, list]) => ({ date, ...summarize(list) }));
}

/** 선수별 */
export function byPlayer(serves, players) {
  const groups = groupBy(serves, (s) => s.player_id);
  return players
    .map((p) => ({ player: p, ...summarize(groups.get(p.id) || []) }))
    .filter((r) => r.n > 0);
}

/** 연습한 날(출석을 체크한 날)들, 최신순 */
export function trainingDays(attendanceRows, upTo = todayKST()) {
  const days = new Set();
  for (const a of attendanceRows) if (a.practice_date <= upTo) days.add(a.practice_date);
  return [...days].sort().reverse();
}

/**
 * 연속 결석 일수 (최근 훈련일부터 거꾸로 세어서 연속으로 빠진 훈련일 수)
 * 반환: Map(playerId → days)
 */
export function absenceStreaks(players, attendanceRows, upTo = todayKST()) {
  const days = trainingDays(attendanceRows, upTo);
  const byKey = new Map(attendanceRows.map((a) => [`${a.practice_date}|${a.player_id}`, a.present]));
  const result = new Map();
  for (const p of players) {
    let streak = 0;
    for (const d of days) {
      // 결석으로 체크된 날만 센다. 출석했거나 그날 체크 기록이 없으면 거기서 멈춘다.
      if (byKey.get(`${d}|${p.id}`) === false) streak += 1;
      else break;
    }
    result.set(p.id, streak);
  }
  return result;
}

const MISS_YOU = [
  (n, d, full) => `${josa(full, '은/는')} 훈련을 안 나온 지 ${d}일째예요ㅠ 보고 싶어요ㅠ`,
  (n, d) => `${n}, 벌써 ${d}일째 안 보여요ㅠ 코트가 허전해요ㅠ`,
  (n, d) => `${josa(n, '이/가')} 없는 지 ${d}일째… 다들 기다리고 있어요ㅠ`,
];
const COME_BACK = [
  (n, d, full) => `${full}! 어서 빨리 연습에 참여하세요!! (${d}일째 결석)`,
  (n, d) => `${n}, ${d}일째예요! 이제 진짜 돌아올 시간이에요!!`,
  (n, d) => `${josa(n, '은/는')} 훈련 안 나온 지 ${d}일째! 공이 기다려요!!`,
];

/** 홈 화면 결석 멘트 (3일째부터) */
export function absenceMessages(players, attendanceRows, today = todayKST()) {
  const streaks = absenceStreaks(players, attendanceRows, today);
  return players
    .map((p) => ({ player: p, days: streaks.get(p.id) || 0 }))
    .filter((r) => r.days >= 3)
    .sort((a, b) => b.days - a.days)
    .map(({ player, days }) => {
      const name = callName(player.name);
      const pool = days >= 5 ? COME_BACK : MISS_YOU;
      const make = seededPick(pool, `${today}:${player.id}`);
      return { player, days, level: days >= 5 ? 'loud' : 'soft', text: make(name, days, player.name.trim()) };
    });
}
