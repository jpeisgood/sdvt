// 날짜는 모두 한국 시간(Asia/Seoul) 기준 'YYYY-MM-DD' 문자열로 다룬다.
// 기기 시계의 시간대가 달라도 같은 날짜로 묶이게 하기 위함.
import { CONFIG } from '../config.js';

const ymdFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: CONFIG.TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const hmFmt = new Intl.DateTimeFormat('ko-KR', {
  timeZone: CONFIG.TIMEZONE,
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

/** Date(또는 ISO 문자열) → 한국 날짜 'YYYY-MM-DD' */
export function toKSTDate(value = new Date()) {
  const d = value instanceof Date ? value : new Date(value);
  return ymdFmt.format(d);
}

export const todayKST = () => toKSTDate(new Date());

function parts(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return { y, m, d };
}

function utc(dateStr) {
  const { y, m, d } = parts(dateStr);
  return new Date(Date.UTC(y, m - 1, d));
}

export function addDays(dateStr, n) {
  const t = utc(dateStr);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}

export function addMonths(monthStr, n) {
  const [y, m] = monthStr.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1 + n, 1));
  return t.toISOString().slice(0, 7);
}

export function weekday(dateStr) {
  return utc(dateStr).getUTCDay();
}

/** 그 주의 월요일 */
export function weekStart(dateStr) {
  const dow = (weekday(dateStr) + 6) % 7;
  return addDays(dateStr, -dow);
}

export const monthOf = (dateStr) => dateStr.slice(0, 7);

export function daysBetween(a, b) {
  return Math.round((utc(b) - utc(a)) / 86400000);
}

/** '12월 10일 (목)' */
export function fmtKoDate(dateStr, { year = false, weekdayName = true } = {}) {
  const { y, m, d } = parts(dateStr);
  const base = `${year ? `${y}년 ` : ''}${m}월 ${d}일`;
  return weekdayName ? `${base} (${WEEKDAYS[weekday(dateStr)]})` : base;
}

/** '2026.12.10' */
export function fmtDot(dateStr) {
  return dateStr ? dateStr.replaceAll('-', '.') : '';
}

/** '12.7 – 12.13' */
export function fmtWeek(startStr) {
  const end = addDays(startStr, 6);
  const a = parts(startStr);
  const b = parts(end);
  return `${a.m}.${a.d} – ${b.m}.${b.d}`;
}

/** '2026년 12월' */
export function fmtMonth(monthStr) {
  const [y, m] = monthStr.split('-').map(Number);
  return `${y}년 ${m}월`;
}

/** ISO 시각 → '17:24' */
export function fmtTime(iso) {
  return hmFmt.format(new Date(iso));
}

/**
 * 입학년도로 학년 계산. 학년도는 CONFIG.GRADE_ROLLOVER(기본 3월 1일)에 바뀐다.
 * 반환: { grade, label }  label 예) '2학년', '졸업생', '입학 예정'
 */
/** 지금 학년도 (3월 1일에 바뀜: 2027년 2월까지는 2026학년도) */
export function currentSchoolYear(today = todayKST()) {
  const { y, m, d } = parts(today);
  const r = CONFIG.GRADE_ROLLOVER;
  const passed = m > r.month || (m === r.month && d >= r.day);
  return passed ? y : y - 1;
}

/**
 * 반·번호 표시. 저장된 반이 올해 것이 아니면 stale: true
 * 예) { text: '1반 12번', stale: false }
 */
export function classLabel(player, today = todayKST()) {
  if (!player?.class_no) return null;
  const text = `${player.class_no}반${player.student_no ? ` ${player.student_no}번` : ''}`;
  const stale = Boolean(player.class_year) && player.class_year !== currentSchoolYear(today);
  return { text, stale, year: player.class_year };
}

export function schoolGrade(entryYear, today = todayKST()) {
  if (!entryYear) return { grade: null, label: '학년 미입력' };
  const schoolYear = currentSchoolYear(today);
  const grade = schoolYear - Number(entryYear) + 1;
  if (grade > 3) return { grade, label: '졸업생', alumni: true };
  if (grade < 1) return { grade, label: '입학 예정' };
  return { grade, label: `${grade}학년` };
}

export function ageOn(birthDate, today = todayKST()) {
  if (!birthDate) return null;
  const b = parts(birthDate);
  const t = parts(today);
  let age = t.y - b.y;
  if (t.m < b.m || (t.m === b.m && t.d < b.d)) age -= 1;
  return age;
}
