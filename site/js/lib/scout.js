// 전력분석관 키보드 기록 코드
//
// 코드 모양: [a]<등번호><기술>[T]<평가>[구역]
//   a      상대 팀 (없으면 우리 팀). 한글 자판이면 'ㅁ'으로 쳐도 된다.
//   등번호  0~99. 모르면 빼도 된다. 우리 서브는 서브 순서를 넣었으면 자동으로 채운다.
//   기술    S 서브 · R 리시브 · E 토스 · A 공격 · B 블로킹 · D 디그
//          (F 프리볼은 2026-12-17부터 입력하지 않는다. 예전 기록을 보여 주려고 이름과 통계만 남겨 둔다)
//   T      팁 (공격에만)
//   평가    # 최고·득점 · + 좋음 · ! 보통 · - 나쁨 · / 넘어감·막힘 · = 실패·실점
//   구역    1~9 공이 떨어진 곳 (도어락 번호, 서브와 공격에만)
// 득점만: p = 우리 득점, ap = 상대 득점 (원인을 적지 않을 때)
// 한 줄에 여러 코드를 띄어 쓰거나 붙여 쓰면 차례로 모두 기록한다: "a5S+ 7R#", "3R#5E+7A#3"
//   서브·공격 뒤에 붙은 숫자 하나는 구역으로 읽는다. 바로 뒤에 기술 글자가 오면 다음 선수 번호로 읽는다.
//
// 점수는 저장하지 않고, 기록을 순서대로 다시 계산해서 만든다 (replayMatch).

export const SKILLS = ['S', 'R', 'E', 'A', 'B', 'D', 'F']; // 통계·예전 기록용 (F 포함)
export const INPUT_SKILLS = ['S', 'R', 'E', 'A', 'B', 'D']; // 버튼·코드표·입력에 쓰는 기술
export const EFFECTS = ['#', '+', '!', '-', '/', '='];

export const SKILL_NAME = { S: '서브', R: '리시브', E: '토스', A: '공격', B: '블로킹', D: '디그', F: '프리볼' };

/** 기술마다 평가 기호의 뜻 */
export const EFFECT_NAME = {
  S: { '#': '서브 득점', '+': '좋은 서브', '!': '보통 서브', '-': '쉬운 서브', '/': '리시브가 바로 넘어옴', '=': '서브 실패' },
  R: { '#': '완벽한 리시브', '+': '좋은 리시브', '!': '보통 리시브', '-': '나쁜 리시브', '/': '바로 넘어간 리시브', '=': '리시브 실패' },
  E: { '#': '완벽한 토스', '+': '좋은 토스', '!': '보통 토스', '-': '나쁜 토스', '/': '바로 넘어간 토스', '=': '토스 범실' },
  A: { '#': '공격 득점', '+': '좋은 공격', '!': '블로킹 맞고 이어감', '-': '쉽게 받힌 공격', '/': '블로킹당함', '=': '공격 범실' },
  B: { '#': '블로킹 득점', '+': '좋은 블로킹', '!': '보통 블로킹', '-': '나쁜 블로킹', '/': '블로킹 맞고 밖으로', '=': '블로킹 범실' },
  D: { '#': '완벽한 디그', '+': '좋은 디그', '!': '보통 디그', '-': '나쁜 디그', '/': '바로 넘어간 디그', '=': '디그 실패' },
  F: { '#': '완벽한 프리볼', '+': '좋은 프리볼', '!': '보통 프리볼', '-': '나쁜 프리볼', '/': '바로 넘어간 프리볼', '=': '프리볼 실패' },
};

/** 평가 기호의 짧은 이름 (버튼용) */
export const EFFECT_SHORT = { '#': '최고', '+': '좋음', '!': '보통', '-': '나쁨', '/': '넘어감', '=': '실패' };

/** 평가 기호 → 화면 색 */
export function effectTone(effect) {
  if (effect === '#') return 'top';
  if (effect === '+') return 'good';
  if (effect === '!') return 'mid';
  if (effect === '-') return 'low';
  return 'bad';
}

const ZONE_SKILLS = new Set(['S', 'A']);

// ---------------------------------------------------------------------------
// 코트 배치 (9인제, 로테이션 없음). 저장 순서는 이 목록 순서와 같다.
// x, y는 우리 코트 반쪽(9m × 9m)에서의 위치(m). y = 0이 네트, 3m가 어택라인.
// ---------------------------------------------------------------------------
export const SLOTS = [
  { key: 'C', label: '센터', x: 3.3, y: 1.6 },
  { key: 'ST', label: '세터', x: 5.7, y: 1.6 },
  { key: 'L', label: '레프트', x: 1.2, y: 4.6 },
  { key: 'FC', label: '앞차', x: 3.4, y: 4.6 },
  { key: 'BC', label: '백차', x: 5.6, y: 4.6 },
  { key: 'R', label: '라이트', x: 7.8, y: 4.6 },
  { key: 'LB', label: '레프트백', x: 1.8, y: 7.6 },
  { key: 'CB', label: '센터백', x: 4.5, y: 7.6 },
  { key: 'RB', label: '라이트백', x: 7.2, y: 7.6 },
];
export const SETTER_SLOT = 1;

/** 저장된 배치를 9칸 배열(등번호 또는 null)로 */
export function normalizeLineup(arr) {
  const out = Array(SLOTS.length).fill(null);
  if (!Array.isArray(arr)) return out;
  for (let i = 0; i < SLOTS.length; i += 1) out[i] = Number.isInteger(arr[i]) ? arr[i] : null;
  return out;
}

/** 배치에 들어 있는 선수 수 */
export const lineupCount = (lineup) => normalizeLineup(lineup).filter((n) => n != null).length;

/** 배치의 세터 등번호 */
export const setterOf = (lineup) => normalizeLineup(lineup)[SETTER_SLOT];

/** 두 배치 사이에 바뀐 자리: [{slot, out, in}] */
export function lineupChanges(before, after) {
  const a = normalizeLineup(before);
  const b = normalizeLineup(after);
  const out = [];
  for (let i = 0; i < SLOTS.length; i += 1) if (a[i] !== b[i]) out.push({ slot: i, out: a[i], in: b[i] });
  return out;
}

/** 조건에 맞는 마지막 배치 기록 (세트 시작 포함) */
export function latestLineupRow(plays, filter = () => true) {
  let best = null;
  for (const p of plays) {
    if (p.deleted_at || (p.kind !== 'lineup' && p.kind !== 'set_start') || !Array.isArray(p.lineup) || !filter(p)) continue;
    if (!best || byPlayOrder(best, p) < 0) best = p;
  }
  return best;
}

// ---------------------------------------------------------------------------
// 한글 자판으로 친 글자를 영문 자판 글자로 바꾸기
// ---------------------------------------------------------------------------
const JAMO_KEY = {
  ㄱ: 'r', ㄲ: 'R', ㄴ: 's', ㄷ: 'e', ㄸ: 'E', ㄹ: 'f', ㅁ: 'a', ㅂ: 'q', ㅃ: 'Q', ㅅ: 't', ㅆ: 'T', ㅇ: 'd',
  ㅈ: 'w', ㅉ: 'W', ㅊ: 'c', ㅋ: 'z', ㅌ: 'x', ㅍ: 'v', ㅎ: 'g',
  ㅏ: 'k', ㅐ: 'o', ㅑ: 'i', ㅒ: 'O', ㅓ: 'j', ㅔ: 'p', ㅕ: 'u', ㅖ: 'P', ㅗ: 'h', ㅛ: 'y', ㅜ: 'n', ㅠ: 'b', ㅡ: 'm', ㅣ: 'l',
  ㅘ: 'hk', ㅙ: 'ho', ㅚ: 'hl', ㅝ: 'nj', ㅞ: 'np', ㅟ: 'nl', ㅢ: 'ml',
  ㄳ: 'rt', ㄵ: 'sw', ㄶ: 'sg', ㄺ: 'fr', ㄻ: 'fa', ㄼ: 'fq', ㄽ: 'ft', ㄾ: 'fx', ㄿ: 'fv', ㅀ: 'fg', ㅄ: 'qt',
};
const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const JUNG = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ';
const JONG = ['', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];

/** 입력에 한글이 섞여 있는지 */
export const hasHangul = (text) => /[ㄱ-ㆎ가-힣]/.test(text || '');

/** 한글 자판으로 친 글자를 같은 자리의 영문 글자로 바꾼다 (예: "7ㄴ#" → "7s#", "메" → "ap") */
export function hangulToKeys(text) {
  let out = '';
  for (const ch of String(text || '')) {
    const code = ch.charCodeAt(0);
    if (code >= 0xac00 && code <= 0xd7a3) {
      const n = code - 0xac00;
      const cho = CHO[Math.floor(n / 588)];
      const jung = JUNG[Math.floor((n % 588) / 28)];
      const jong = JONG[n % 28];
      out += (JAMO_KEY[cho] || '') + (JAMO_KEY[jung] || '') + (jong ? JAMO_KEY[jong] || '' : '');
    } else if (JAMO_KEY[ch]) {
      out += JAMO_KEY[ch];
    } else {
      out += ch;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// 코드 읽기
// ---------------------------------------------------------------------------
/**
 * 코드 하나 읽기. 성공하면 ok:true, 아직 덜 쳤거나 틀리면 ok:false와 안내 문구(error)를 돌려준다.
 * @returns {{ok:boolean, error?:string, partial?:boolean, kind?:'touch'|'point', team?:'us'|'them',
 *            jersey?:number|null, skill?:string|null, skillType?:'T'|null, effect?:string|null, zone?:number|null, code?:string}}
 */
export function parseCode(raw) {
  const text = hangulToKeys(raw).trim().toUpperCase();
  if (!text) return { ok: false, empty: true, error: '' };
  if (/\s/.test(text)) return { ok: false, error: '코드 하나에는 띄어쓰기를 넣지 않아요.' };

  // a 한 글자만 쳤으면 상대 팀 코드를 시작한 것으로 본다 (우리 공격은 A 다음에 평가가 바로 온다)
  if (text === 'A') {
    return { ok: false, partial: true, kind: 'touch', team: 'them', jersey: null, skill: null, skillType: null, effect: null, zone: null, error: '상대 팀: 번호(몰라도 돼요) → 기술 → 평가 순서로 이어서 쳐요.' };
  }

  // 맨 앞의 a(상대) 또는 *(우리)
  let team = 'us';
  let rest = text;
  if (rest[0] === '*') {
    rest = rest.slice(1);
  } else if (rest[0] === 'A' && rest.length > 1 && /[0-9SREABDFP]/.test(rest[1])) {
    // "A5…", "AS…", "AP"처럼 뒤에 번호·기술·p가 오면 상대 표시. "A#", "AT#"는 우리 공격.
    team = 'them';
    rest = rest.slice(1);
  }

  if (rest === 'P') {
    return { ok: true, kind: 'point', team, jersey: null, skill: null, skillType: null, effect: null, zone: null, code: team === 'them' ? 'ap' : 'p' };
  }

  const m = /^(\d{0,2})([SREABDF]?)(T?)([#+!\-/=]?)(\d?)(.*)$/.exec(rest);
  const base = { kind: 'touch', team };
  if (!m) return { ...base, ok: false, error: '알 수 없는 글자가 있어요.' };
  const [, num, skill, tip, effect, zone, extra] = m;
  const jersey = num ? Number(num) : null;
  const parts = { ...base, jersey, skill: skill || null, skillType: tip ? 'T' : null, effect: effect || null, zone: zone ? Number(zone) : null };

  if (!skill && !effect && zone) return { ...parts, ok: false, error: '등번호는 두 자리까지예요.' };
  if (extra) {
    if (/^\d/.test(extra) && zone) return { ...parts, ok: false, error: '구역은 1~9 한 자리예요.' };
    return { ...parts, ok: false, error: `"${extra}"는 읽을 수 없어요. 순서: 번호 → 기술 → 평가 → 구역` };
  }
  if (!skill) {
    if (tip) return { ...parts, ok: false, error: 'T(팁)는 공격 A 뒤에 붙여요. 예: 5AT#' };
    if (effect || zone) return { ...parts, ok: false, error: '기술 글자가 빠졌어요. 예: 7S#' };
    return { ...parts, ok: false, partial: true, error: '기술: S 서브 · R 리시브 · E 토스 · A 공격 · B 블로킹 · D 디그' };
  }
  if (skill === 'F') return { ...parts, ok: false, error: '프리볼(F)은 기록하지 않아요. 기술: S · R · E · A · B · D' };
  if (tip && skill !== 'A') return { ...parts, ok: false, error: 'T(팁)는 공격(A)에만 붙여요.' };
  if (!effect) {
    if (zone) return { ...parts, ok: false, error: '평가 기호가 빠졌어요. 구역 번호는 평가 다음에 적어요.' };
    return { ...parts, ok: false, partial: true, error: '평가: # 최고 · + 좋음 · ! 보통 · - 나쁨 · / 넘어감 · = 실패' };
  }
  if (zone && !ZONE_SKILLS.has(skill)) return { ...parts, ok: false, error: '구역 번호는 서브(S)와 공격(A)에만 붙여요.' };
  if (zone === '0') return { ...parts, ok: false, error: '구역은 1~9번이에요.' };

  return { ...parts, ok: true, code: formatCode(parts) };
}

const THEM_NEXT = /[0-9SREABDFP]/; // a 다음에 이 글자가 오면 a는 상대 표시
const SKILL_CHAR = /[SREABDF]/;
const EFFECT_CHAR = /[#+!\-/=]/;
const DIGIT = /[0-9]/;

/** 서브·공격 평가 뒤의 숫자를 구역으로 읽을지 (뒤에 기술 글자가 오면 다음 선수 번호) */
function takesZone(up, i) {
  let k = 0;
  while (i + k < up.length && DIGIT.test(up[i + k])) k += 1;
  if (!k) return false;
  const nx = up[i + k];
  const nextIsSkill = nx && (SKILL_CHAR.test(nx) && !(nx === 'A' && up[i + k + 1] && THEM_NEXT.test(up[i + k + 1])));
  if (!nextIsSkill) return true; // 끝, 띄어쓰기, 상대 표시 a 앞 → 구역
  return k >= 3; // 숫자 1~2개 뒤에 기술 글자 → 다음 선수 번호
}

/** 붙여 쓴 코드를 하나씩 나누기: "3R#5E+7A#3" → ["3R#", "5E+", "7A#3"] */
export function splitCodes(raw) {
  const out = [];
  for (const chunk of hangulToKeys(raw).split(/[\s,]+/)) {
    if (!chunk) continue;
    const up = chunk.toUpperCase();
    let i = 0;
    while (i < up.length) {
      const start = i;
      if (up[i] === '*') i += 1;
      else if (up[i] === 'A' && i + 1 < up.length && THEM_NEXT.test(up[i + 1])) i += 1;
      if (up[i] === 'P') {
        i += 1;
        out.push(chunk.slice(start, i));
        continue;
      }
      while (i < up.length && DIGIT.test(up[i])) i += 1;
      let skill = null;
      if (i < up.length && SKILL_CHAR.test(up[i])) skill = up[i++];
      if (i < up.length && up[i] === 'T') i += 1;
      let effect = false;
      if (i < up.length && EFFECT_CHAR.test(up[i])) {
        i += 1;
        effect = true;
      }
      if (effect && ZONE_SKILLS.has(skill) && takesZone(up, i)) i += 1;
      if (i === start) i += 1; // 읽을 수 없는 글자 하나
      out.push(chunk.slice(start, i));
    }
  }
  return out;
}

/**
 * 줄의 마지막 코드와 그 앞부분 나누기 (버튼 입력은 마지막 코드만 고친다).
 * 붙여 쓴 코드도 나눈다: "2R#3E" → { head: "2R#", last: "3E" }. 줄이 띄어쓰기로 끝나면 last는 빈 글자.
 */
export function splitLastCode(raw) {
  const keys = hangulToKeys(raw);
  const m = /^(.*?)([^\s,]*)$/s.exec(keys);
  const chunk = m[2];
  const codes = splitCodes(chunk);
  const last = codes.length ? codes[codes.length - 1] : '';
  return { head: m[1] + chunk.slice(0, chunk.length - last.length), last };
}

/** 코드 여러 개(띄어쓰기·쉼표로 나누거나 붙여 씀) 읽기 */
export function parseLine(raw) {
  return splitCodes(raw).map((t) => ({ text: t, ...parseCode(t) }));
}

/** 부분으로 코드 글자 만들기 (버튼 입력용) */
export function formatCode({ team, jersey, skill, skillType, effect, zone, kind }) {
  if (kind === 'point') return team === 'them' ? 'ap' : 'p';
  return `${team === 'them' ? 'a' : ''}${jersey ?? ''}${skill || ''}${skillType ? 'T' : ''}${effect || ''}${zone ?? ''}`;
}

/** 아직 덜 친 코드도 부분별로 읽기 (버튼 입력에서 지금 고른 것을 표시하려고) */
export function looseParts(raw) {
  const p = parseCode(raw);
  if (p.empty) return { team: 'us', jersey: null, skill: null, skillType: null, effect: null, zone: null, kind: 'touch' };
  return {
    team: p.team || 'us',
    jersey: p.jersey ?? null,
    skill: p.skill ?? null,
    skillType: p.skillType ?? null,
    effect: p.effect ?? null,
    zone: p.zone ?? null,
    kind: p.kind || 'touch',
  };
}

// ---------------------------------------------------------------------------
// 득점 판정
// ---------------------------------------------------------------------------
const other = (team) => (team === 'us' ? 'them' : 'us');

/** 이 기록이 끝낸 랠리를 어느 팀이 가져가는지 (랠리를 끝내지 않으면 null) */
export function pointWinner(p) {
  if (p.kind === 'point') return p.team;
  if (p.kind !== 'touch') return null;
  const key = `${p.skill}${p.effect}`;
  if (key === 'S#' || key === 'A#' || key === 'B#') return p.team;
  if (p.effect === '=') return other(p.team);
  if (key === 'A/' || key === 'B/') return other(p.team);
  return null;
}

// 같은 랠리를 두 팀 쪽에서 함께 적은 짝 (예: 상대 서브 득점 + 우리 리시브 실패). 점수는 한 번만 준다.
const PAIRS = new Set(['S#|R=', 'A#|D=', 'A#|B/', 'A#|B=', 'A/|B#', 'A#|F=']);
function isPair(a, b) {
  if (a.kind !== 'touch' || b.kind !== 'touch' || a.team === b.team) return false;
  const x = `${a.skill}${a.effect}`;
  const y = `${b.skill}${b.effect}`;
  return PAIRS.has(`${x}|${y}`) || PAIRS.has(`${y}|${x}`);
}

export const byPlayOrder = (a, b) =>
  a.occurred_at < b.occurred_at ? -1 : a.occurred_at > b.occurred_at ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;

/** 세트 목표 점수 */
export function setTarget(match, setNo) {
  return setNo >= (match?.best_of || 3) ? match?.final_set_points || 21 : match?.set_points || 21;
}

/** 세트가 끝났는지 (목표 점수에 먼저 닿고 2점 이상 앞섬) */
export function isSetOver(us, them, target) {
  return (us >= target || them >= target) && Math.abs(us - them) >= 2;
}

/**
 * 경기 기록을 처음부터 다시 따라가며 세트, 랠리, 점수, 서브 차례를 만든다.
 * @param {object} match
 * @param {Array} plays 이 경기의 기록 (지운 기록 포함 가능, 여기서 뺀다)
 */
export function replayMatch(match, plays) {
  const live = plays.filter((p) => !p.deleted_at && p.match_id === match?.id).sort(byPlayOrder);
  const sets = new Map();
  const getSet = (no) => {
    if (!sets.has(no)) {
      sets.set(no, { no, started: false, firstServe: null, serveOrder: [], lineup: normalizeLineup(null), us: 0, them: 0, rallies: [], target: setTarget(match, no) });
    }
    return sets.get(no);
  };

  for (const p of live) {
    const set = getSet(p.set_no);
    if (p.kind === 'set_start') {
      // 같은 세트를 다시 시작했으면 마지막 것을 따른다 (점수는 그대로)
      set.started = true;
      set.firstServe = p.team;
      set.serveOrder = Array.isArray(p.serve_order) ? p.serve_order.filter((n) => Number.isInteger(n)) : [];
      set.lineup = normalizeLineup(p.lineup);
      set.startId = p.id;
      continue;
    }
    if (p.kind === 'lineup') {
      // 교체·재배치: 나간 선수의 서브 차례를 들어온 선수가 이어받는다
      for (const ch of lineupChanges(set.lineup, p.lineup)) {
        if (ch.out == null || ch.in == null) continue;
        set.serveOrder = set.serveOrder.map((n) => (n === ch.out ? ch.in : n));
      }
      set.lineup = normalizeLineup(p.lineup);
      continue;
    }
    const w = pointWinner(p);
    const cur = set.rallies[set.rallies.length - 1];
    let rally = cur;
    if (!cur) rally = null;
    else if (cur.winner) {
      if (w && w === cur.winner && isPair(cur.closer, p)) {
        cur.plays.push(p);
        if (p.team === cur.winner) cur.credit = p; // 이긴 팀이 직접 만든 득점(예: 블로킹 득점)을 원인으로
        continue;
      }
      rally = null;
    } else if (p.kind === 'touch' && p.skill === 'S' && cur.plays.some((x) => x.kind === 'touch' && x.skill === 'S')) {
      cur.unfinished = true; // 점수 없이 다음 서브가 들어옴: 앞 랠리 결과를 놓침
      rally = null;
    }
    if (!rally) {
      rally = { no: set.rallies.length + 1, plays: [], winner: null, closer: null, credit: null, serving: null, order: set.serveOrder };
      set.rallies.push(rally);
    }
    rally.plays.push(p);
    if (w && !rally.winner) {
      rally.winner = w;
      rally.closer = p;
      rally.credit = p;
      set[w] += 1;
      rally.score = { us: set.us, them: set.them };
    }
  }

  // 서브 차례: 세트 첫 서브 → 그 뒤로는 랠리를 이긴 팀. 서브 코드가 있으면 그것을 믿는다.
  const ordered = [...sets.values()].sort((a, b) => a.no - b.no);
  for (const set of ordered) {
    let serving = set.firstServe;
    let turn = -1; // 우리 서브 순서 몇 번째인지
    let last = null;
    const advance = (team) => {
      if (team === 'us' && last !== 'us') turn += 1;
      last = team;
    };
    for (const r of set.rallies) {
      const s = r.plays.find((x) => x.kind === 'touch' && x.skill === 'S');
      if (s) serving = s.team;
      r.serving = serving;
      if (serving) advance(serving);
      if (serving === 'us') {
        r.serverJersey = s && s.team === 'us' && s.jersey != null ? s.jersey : orderAt(r.order, turn);
      }
      if (r.winner) serving = r.winner;
    }
    set.nextServe = serving;
    if (serving === 'us') {
      const peek = last === 'us' ? turn : turn + 1;
      set.nextServerJersey = orderAt(set.serveOrder, peek);
    } else {
      set.nextServerJersey = null;
    }
    set.over = isSetOver(set.us, set.them, set.target);
    set.winner = set.over ? (set.us > set.them ? 'us' : 'them') : null;
  }

  const wins = { us: 0, them: 0 };
  for (const s of ordered) if (s.winner) wins[s.winner] += 1;
  const need = Math.floor((match?.best_of || 3) / 2) + 1;
  const current = ordered.length ? ordered[ordered.length - 1] : null;
  return {
    sets: ordered,
    current,
    wins,
    need,
    decided: wins.us >= need || wins.them >= need,
    matchWinner: wins.us >= need ? 'us' : wins.them >= need ? 'them' : null,
  };
}

/**
 * 아직 저장하지 않은 코드가 점수를 바꾸는지 미리 계산 (미리보기용)
 * @returns {Array<'us'|'them'|null>} 코드마다 점수를 가져가는 팀 (같은 점수의 짝 기록이면 null)
 */
export function predictPoints(match, plays, rows) {
  const far = new Date(Date.now() + 365 * 24 * 3600 * 1000).getTime();
  const draft = rows.map((r, i) => ({ ...r, id: `~draft${i}`, match_id: match.id, occurred_at: new Date(far + i).toISOString(), deleted_at: null }));
  const r = replayMatch(match, [...plays, ...draft]);
  const closers = new Map();
  for (const s of r.sets) for (const x of s.rallies) if (x.closer && x.closer.id.startsWith('~draft')) closers.set(x.closer.id, x.winner);
  return draft.map((d) => closers.get(d.id) || null);
}

function orderAt(order, i) {
  if (!order || !order.length || i < 0) return null;
  return order[i % order.length];
}

// ---------------------------------------------------------------------------
// 통계
// ---------------------------------------------------------------------------
const emptyCounts = () => ({ n: 0, '#': 0, '+': 0, '!': 0, '-': 0, '/': 0, '=': 0, tip: 0, tipPts: 0 });

/** 우리 팀 기술별 횟수 */
export function skillCounts(plays) {
  const out = Object.fromEntries(SKILLS.map((s) => [s, emptyCounts()]));
  for (const p of plays) {
    if (p.deleted_at || p.kind !== 'touch' || p.team !== 'us') continue;
    const c = out[p.skill];
    c.n += 1;
    c[p.effect] += 1;
    if (p.skill_type === 'T') {
      c.tip += 1;
      if (p.effect === '#') c.tipPts += 1;
    }
  }
  return out;
}

const rate = (num, den) => (den ? num / den : null);

/** 기술마다 가장 중요한 숫자 (분모는 언제나 그 기술의 전체 횟수) */
export function skillKeyRates(c, skill) {
  switch (skill) {
    case 'S':
      return [
        { label: '서브 득점', num: c['#'], den: c.n },
        { label: '서브 실패', num: c['='], den: c.n, bad: true },
      ];
    case 'R':
      return [
        { label: '좋은 리시브(#+)', num: c['#'] + c['+'], den: c.n },
        { label: '리시브 실패', num: c['='], den: c.n, bad: true },
      ];
    case 'E':
      return [
        { label: '좋은 토스(#+)', num: c['#'] + c['+'], den: c.n },
        { label: '토스 범실', num: c['='], den: c.n, bad: true },
      ];
    case 'A':
      return [
        { label: '공격 득점', num: c['#'], den: c.n },
        { label: '범실·블로킹당함', num: c['='] + c['/'], den: c.n, bad: true },
      ];
    case 'B':
      return [
        { label: '블로킹 득점', num: c['#'], den: c.n },
        { label: '블로킹 범실', num: c['='] + c['/'], den: c.n, bad: true },
      ];
    default:
      return [
        { label: '살린 공(#+!)', num: c['#'] + c['+'] + c['!'], den: c.n },
        { label: '실패', num: c['='], den: c.n, bad: true },
      ];
  }
}

/** 공격 효율 = (득점 − 범실 − 블로킹당함) ÷ 공격 수 */
export function attackEfficiency(c) {
  return c.n ? (c['#'] - c['='] - c['/']) / c.n : null;
}

/** 선수별 기술 횟수 (우리 팀). 등번호만 있고 명단에 없는 선수는 번호로 묶는다. */
export function playerSkillRows(plays, players) {
  const byId = new Map(players.map((p) => [p.id, p]));
  const rows = new Map();
  for (const p of plays) {
    if (p.deleted_at || p.kind !== 'touch' || p.team !== 'us') continue;
    const key = p.player_id || (p.jersey != null ? `#${p.jersey}` : '#?');
    if (!rows.has(key)) {
      const pl = p.player_id ? byId.get(p.player_id) : null;
      rows.set(key, {
        key,
        player: pl || null,
        number: pl ? pl.number : p.jersey,
        name: pl ? pl.name : p.jersey != null ? `${p.jersey}번 (명단에 없음)` : '번호 모름',
        skills: Object.fromEntries(SKILLS.map((s) => [s, emptyCounts()])),
        total: 0,
      });
    }
    const r = rows.get(key);
    const c = r.skills[p.skill];
    c.n += 1;
    c[p.effect] += 1;
    if (p.skill_type === 'T') {
      c.tip += 1;
      if (p.effect === '#') c.tipPts += 1;
    }
    r.total += 1;
  }
  return [...rows.values()].sort((a, b) => (a.number ?? 999) - (b.number ?? 999) || a.name.localeCompare(b.name, 'ko'));
}

/** 랠리를 끝낸 기록 → 득점·실점 원인 이름 */
export function pointReason(closer, winner) {
  if (!closer) return '기타';
  if (closer.kind === 'point') return winner === 'us' ? '원인 안 적은 득점' : '원인 안 적은 실점';
  const mine = closer.team === winner; // 이긴 팀이 직접 만든 득점인지
  const s = closer.skill;
  const tip = closer.skill_type === 'T';
  if (winner === 'us') {
    if (mine) return s === 'S' ? '서브 득점' : s === 'A' ? (tip ? '팁 득점' : '스파이크 득점') : s === 'B' ? '블로킹 득점' : '기타 득점';
    return '상대 실수';
  }
  if (mine) return s === 'S' ? '상대 서브 득점' : s === 'A' ? '상대 공격 득점' : s === 'B' ? '상대 블로킹 득점' : '상대 득점';
  if (s === 'S') return '우리 서브 실패';
  if (s === 'R') return '리시브 실패';
  if (s === 'A') return closer.effect === '/' ? '공격이 블로킹당함' : '공격 범실';
  if (s === 'E') return '토스 범실';
  if (s === 'B') return '블로킹 범실';
  return '디그·수비 실패';
}

export const WIN_REASONS = ['스파이크 득점', '팁 득점', '서브 득점', '블로킹 득점', '상대 실수', '기타 득점', '원인 안 적은 득점'];
/** 원인을 적지 않은 점수 (약점 찾기에서는 빼고 본다) */
export const UNKNOWN_REASONS = new Set(['원인 안 적은 득점', '원인 안 적은 실점']);
export const LOSS_REASONS = [
  '상대 공격 득점',
  '상대 서브 득점',
  '상대 블로킹 득점',
  '우리 서브 실패',
  '리시브 실패',
  '공격 범실',
  '공격이 블로킹당함',
  '토스 범실',
  '블로킹 범실',
  '디그·수비 실패',
  '상대 득점',
  '원인 안 적은 실점',
];

/** 득점 방법과 실점 원인 세기 */
export function pointSources(sets) {
  const win = new Map();
  const loss = new Map();
  for (const s of sets) {
    for (const r of s.rallies) {
      if (!r.winner) continue;
      const reason = pointReason(r.credit || r.closer, r.winner);
      const m = r.winner === 'us' ? win : loss;
      m.set(reason, (m.get(reason) || 0) + 1);
    }
  }
  const list = (m, order) =>
    order.filter((k) => m.get(k)).map((k) => ({ label: k, n: m.get(k) }));
  return { win: list(win, WIN_REASONS), loss: list(loss, LOSS_REASONS) };
}

/** 기록 한 줄을 한국어로 */
export function describePlay(p, playerOf) {
  if (p.kind === 'set_start') return `${p.set_no}세트 시작 · ${p.team === 'us' ? '우리' : '상대'} 서브부터`;
  if (p.kind === 'point') return p.team === 'us' ? '우리 득점 (원인 적지 않음)' : '상대 득점 (원인 적지 않음)';
  if (p.kind === 'lineup') {
    if (p.lineup_reason === 'sub') return `선수 교체 · ${p.code.replace(/^교체\s*/, '')}`;
    return p.lineup_reason === 'change' ? `코트 재배치 · ${lineupCount(p.lineup)}명` : `코트 배치 · ${lineupCount(p.lineup)}명`;
  }
  const who = whoLabel(p, playerOf);
  const what = EFFECT_NAME[p.skill]?.[p.effect] || `${SKILL_NAME[p.skill] || p.skill} ${p.effect}`;
  const tip = p.skill_type === 'T' ? ' (팁)' : '';
  const zone = p.zone ? ` · ${p.zone}번 구역` : '';
  return `${who} · ${what}${tip}${zone}`;
}

export function whoLabel(p, playerOf) {
  if (p.team === 'them') return p.jersey != null ? `상대 ${p.jersey}번` : '상대';
  const pl = playerOf ? playerOf(p) : null;
  if (pl) return `${pl.number ?? p.jersey ?? ''}번 ${pl.name}`.trim();
  return p.jersey != null ? `${p.jersey}번` : '우리 팀';
}

// ---------------------------------------------------------------------------
// 연계 통계: 리시브(디그·프리볼) → 토스 → 공격이 이어진 기록
// ---------------------------------------------------------------------------
/**
 * 우리 공격마다 바로 앞의 우리 토스, 그 앞의 첫 터치(리시브·디그·프리볼)를 찾는다.
 * 경기는 경기별, 연습은 날짜별로 기록 순서를 따라간다. 득점만(p), 세트 시작, 배치 기록은 연결을 끊는다.
 * @returns {{attacks:Array<{attack:object, set:object|null, first:object|null}>}}
 */
export function linkChains(plays) {
  const groups = new Map();
  for (const p of plays) {
    if (p.deleted_at) continue;
    const key = p.match_id ? `m:${p.match_id}` : `d:${p.practice_date}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(p);
  }
  const attacks = [];
  for (const list of groups.values()) {
    list.sort(byPlayOrder);
    let prev = null; // 바로 앞 터치
    const firstOf = new Map(); // 토스 id → 그 앞 첫 터치
    for (const p of list) {
      if (p.kind !== 'touch') {
        prev = null;
        continue;
      }
      if (p.team === 'us' && p.skill === 'E' && prev && prev.team === 'us' && ['R', 'D', 'F'].includes(prev.skill)) firstOf.set(p.id, prev);
      if (p.team === 'us' && p.skill === 'A') {
        const set = prev && prev.team === 'us' && prev.skill === 'E' ? prev : null;
        attacks.push({ attack: p, set, first: set ? firstOf.get(set.id) || null : null });
      }
      prev = p;
    }
  }
  return { attacks };
}

const attackTally = () => ({ n: 0, kill: 0, err: 0 });
function addAttack(t, a) {
  t.n += 1;
  if (a.effect === '#') t.kill += 1;
  if (a.effect === '=' || a.effect === '/') t.err += 1;
}

/** 연계 통계 묶음 */
export function linkStats(plays, players = []) {
  const byId = new Map(players.map((p) => [p.id, p]));
  const { attacks } = linkChains(plays);
  const withSet = attacks.filter((x) => x.set);
  const who = (a) => {
    const pl = a.player_id ? byId.get(a.player_id) : null;
    return { key: a.player_id || `#${a.jersey ?? '?'}`, number: pl ? pl.number : a.jersey, name: pl ? pl.name : a.jersey != null ? `${a.jersey}번` : '번호 모름' };
  };

  // 토스 분배: 토스를 받아 공격한 선수별
  const dist = new Map();
  for (const x of withSet) {
    const w = who(x.attack);
    if (!dist.has(w.key)) dist.set(w.key, { ...w, ...attackTally(), zones: {} });
    const d = dist.get(w.key);
    addAttack(d, x.attack);
  }
  // 공격수별 떨어진 구역 (토스 기록이 없는 공격도 포함)
  const zonesBy = new Map();
  for (const x of attacks) {
    if (!x.attack.zone) continue;
    const w = who(x.attack);
    if (!zonesBy.has(w.key)) zonesBy.set(w.key, { ...w, zones: {}, n: 0 });
    const z = zonesBy.get(w.key);
    z.zones[x.attack.zone] = (z.zones[x.attack.zone] || 0) + 1;
    z.n += 1;
  }

  // 첫 터치 평가 → 공격 결과, 토스 평가 → 공격 결과
  const byFirst = Object.fromEntries(EFFECTS.map((e) => [e, attackTally()]));
  const bySet = Object.fromEntries(EFFECTS.map((e) => [e, attackTally()]));
  for (const x of withSet) {
    addAttack(bySet[x.set.effect], x.attack);
    if (x.first) addAttack(byFirst[x.first.effect], x.attack);
  }
  const distList = [...dist.values()].sort((a, b) => b.n - a.n || (a.number ?? 999) - (b.number ?? 999));
  return {
    totalAttacks: attacks.length,
    linked: withSet.length,
    dist: distList,
    zones: [...zonesBy.values()].sort((a, b) => b.n - a.n),
    byFirst,
    bySet,
  };
}
