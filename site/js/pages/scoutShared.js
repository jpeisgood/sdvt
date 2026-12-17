// 키보드 코드 기록 부품 (친선경기와 리시브·토스·공격 화면이 함께 쓴다)
// B 등급(기록): 장식 애니메이션 없음, 누르면 바로 반영, 되돌리기 항상 보임
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { html, cx } from '../lib/html.js';
import { Icon } from '../ui/icons.js';
import { Portal, RowSync } from '../ui/common.js';
import { recordPlays, undoLastPlay, softDeletePlay, restorePlay, toast } from '../data/store.js';
import {
  EFFECTS,
  EFFECT_NAME,
  EFFECT_SHORT,
  SKILLS,
  INPUT_SKILLS,
  SKILL_NAME,
  attackEfficiency,
  describePlay,
  effectTone,
  formatCode,
  hasHangul,
  hangulToKeys,
  linkStats,
  looseParts,
  normalizeLineup,
  parseCode,
  splitLastCode,
  SLOTS,
  parseLine,
  UNKNOWN_REASONS,
  pointWinner,
  skillKeyRates,
} from '../lib/scout.js';
import { fmtTime } from '../lib/dates.js';
import { pct } from '../lib/util.js';

const PAD_PREF = 'sdvt.pref.scoutPad.v1';
const AUTO_SETTER_PREF = 'sdvt.pref.autoSetter.v1';
const GUIDE_PREF = 'sdvt.pref.guideWin.v1'; // 코드표 창: 열림, 위치

function readGuidePref() {
  try {
    return JSON.parse(localStorage.getItem(GUIDE_PREF)) || {};
  } catch {
    return {};
  }
}
function saveGuidePref(patch) {
  try {
    localStorage.setItem(GUIDE_PREF, JSON.stringify({ ...readGuidePref(), ...patch }));
  } catch {
    // 무시
  }
}

function readAutoSetterPref() {
  try {
    return localStorage.getItem(AUTO_SETTER_PREF) !== 'off';
  } catch {
    return true;
  }
}

/** 등번호 → 선수, 선수 id → 선수 */
export function usePlayerIndex(players) {
  return useMemo(() => {
    const active = players.filter((p) => !p.deleted_at);
    const byNumber = new Map();
    for (const p of active) if (p.number != null && !byNumber.has(p.number)) byNumber.set(p.number, p);
    const byId = new Map(players.map((p) => [p.id, p]));
    const playerOf = (row) => {
      if (row.team !== 'us') return null;
      if (row.player_id) return byId.get(row.player_id) || null;
      return row.jersey != null ? byNumber.get(row.jersey) || null : null;
    };
    return { active, byNumber, byId, playerOf };
  }, [players]);
}

/** 62% (8/13) */
export function rateText(num, den) {
  return den ? `${pct(num, den)} (${num}/${den})` : '–';
}

function readPadPref() {
  try {
    const v = localStorage.getItem(PAD_PREF);
    if (v === 'open') return true;
    if (v === 'closed') return false;
  } catch {
    // 무시
  }
  return window.matchMedia('(pointer: coarse)').matches;
}

/**
 * 코드 입력 칸 + 미리보기 + 버튼 입력
 * @param {{context:'match'|'practice', matchId?:string, setNo?:number, nextServer?:number|null,
 *          players:Array, disabled?:boolean, disabledText?:string, undoFilter?:Function}} props
 */
export function CodeEntry({ context, matchId = null, setNo = null, nextServer = null, players, lineup = null, disabled = false, disabledText = '', undoFilter, predict }) {
  const idx = usePlayerIndex(players);
  const court = useMemo(() => (lineup ? normalizeLineup(lineup) : null), [lineup]);
  const courtSet = useMemo(() => (court ? new Set(court.filter((n) => n != null)) : null), [court]);
  const setter = court ? court[1] : null;
  const [autoSetter, setAutoSetter] = useState(readAutoSetterPref);
  const autoSuffix = autoSetter && setter != null ? `${setter}E` : null;
  const [text, setText] = useState('');
  const [shake, setShake] = useState(false);
  const [last, setLast] = useState(null);
  const [padOpen, setPadOpen] = useState(readPadPref);
  const [guideOpen, setGuideOpen] = useState(() => readGuidePref().open === true);
  function toggleGuide(next = !guideOpen) {
    setGuideOpen(next);
    saveGuidePref({ open: next });
  }
  const inputRef = useRef(null);
  const pendingEnter = useRef(false);
  const isMatch = context === 'match';

  useEffect(() => {
    try {
      localStorage.setItem(AUTO_SETTER_PREF, autoSetter ? 'on' : 'off');
    } catch {
      // 무시
    }
  }, [autoSetter]);

  useEffect(() => {
    try {
      localStorage.setItem(PAD_PREF, padOpen ? 'open' : 'closed');
    } catch {
      // 무시
    }
  }, [padOpen]);

  // PC에서는 화면에 들어오면 바로 칠 수 있게
  useEffect(() => {
    if (!disabled && !window.matchMedia('(pointer: coarse)').matches) inputRef.current?.focus({ preventScroll: true });
  }, [disabled, setNo]);

  /** 읽은 코드에 선수, 자동 서버, 득점 판정을 붙인다 */
  function resolve(t) {
    if (!t.ok) return t;
    if (!isMatch && (t.team === 'them' || t.kind === 'point')) {
      return { ...t, ok: false, error: '연습 기록에는 상대 팀(a)과 득점(p)을 쓰지 않아요.' };
    }
    let jersey = t.jersey;
    let auto = false;
    if (isMatch && t.kind === 'touch' && t.team === 'us' && t.skill === 'S' && jersey == null && nextServer != null) {
      jersey = nextServer;
      auto = true;
    }
    if (t.team === 'us' && jersey != null && courtSet && !courtSet.has(jersey)) {
      return { ...t, jersey, ok: false, error: `${jersey}번은 지금 코트에 없어요. 바꿨으면 위 코트 배치에서 교체해 주세요.` };
    }
    const player = t.team === 'us' && jersey != null ? idx.byNumber.get(jersey) || null : null;
    const warn = t.team === 'us' && jersey != null && !player ? `${jersey}번 선수가 명단에 없어요. 번호만 저장해요.` : null;
    const row = { kind: t.kind, team: t.team, skill: t.skill, effect: t.effect };
    const winner = isMatch ? pointWinner(row) : null;
    const code = formatCode({ ...t, jersey });
    return { ...t, jersey, auto, player, warn, winner, code };
  }

  /** 점수 판정: 경기 기록 전체를 다시 계산해서 정확히 (짝 기록은 점수 없음) */
  function withWinners(list) {
    if (!isMatch || !predict || !list.length || !list.every((t) => t.ok)) return list;
    const winners = predict(list.map((t) => ({ kind: t.kind, team: t.team, jersey: t.jersey, skill: t.skill, skill_type: t.skillType, effect: t.effect, zone: t.zone, code: t.code, set_no: setNo })));
    return list.map((t, i) => ({ ...t, winner: winners[i] }));
  }

  /** 리시브 #·+ 다음에 저절로 들어간 "세터번호E"가 평가 없이 남아 있으면 빼고 저장한다 */
  function readLine(raw) {
    let list = parseLine(raw);
    let pending = null;
    const last = list[list.length - 1];
    const prev = list[list.length - 2];
    if (autoSuffix && last && last.partial && last.text.toUpperCase() === autoSuffix && prev && prev.ok && prev.skill === 'R') {
      list = list.slice(0, -1);
      pending = last.text;
    }
    return { list: withWinners(list.map(resolve)), pending };
  }

  /** 우리 리시브가 #·+로 끝나면 세터 번호와 E를 붙여 준다 */
  function withAutoSetter(prev, next) {
    if (!autoSuffix || next.length <= prev.length || /[\s,]$/.test(next)) return next;
    const list = parseLine(next);
    const last = list[list.length - 1];
    if (!last || !last.ok || last.team !== 'us' || last.skill !== 'R' || !['#', '+'].includes(last.effect)) return next;
    if (!hangulToKeys(next).toUpperCase().endsWith(last.text.toUpperCase())) return next;
    if (last.jersey === setter) return next; // 세터가 받았으면 다른 선수가 올린다
    return next + autoSuffix;
  }

  const read = useMemo(() => readLine(text), [text, nextServer, idx, isMatch, predict, setNo, courtSet, setter]);
  const tokens = read.list;
  const allOk = tokens.length > 0 && tokens.every((t) => t.ok);

  function save(raw) {
    if (disabled) return;
    const { list } = readLine(raw ?? inputRef.current?.value ?? text);
    if (!list.length) return;
    const bad = list.find((t) => !t.ok);
    if (bad) {
      setShake(true);
      inputRef.current?.focus({ preventScroll: true });
      return;
    }
    const rows = recordPlays(
      list.map((t) => ({
        context,
        match_id: isMatch ? matchId : null,
        set_no: isMatch ? setNo : null,
        kind: t.kind,
        team: t.team,
        player_id: t.player?.id ?? null,
        jersey: t.kind === 'touch' ? t.jersey : null,
        skill: t.skill,
        skill_type: t.skillType,
        effect: t.effect,
        zone: t.zone,
        code: t.code,
      })),
    );
    if (!rows.length) return;
    navigator.vibrate?.(10);
    setLast(list.map((t) => ({ code: t.code, text: describePlay({ ...t, skill_type: t.skillType }, () => t.player), winner: t.winner })));
    setText('');
    if (inputRef.current) inputRef.current.value = '';
    inputRef.current?.focus({ preventScroll: true });
  }

  function savePoint(team) {
    if (disabled) return;
    save(team === 'them' ? 'ap' : 'p');
  }

  function undo() {
    const r = undoLastPlay(undoFilter);
    if (!r) return;
    setLast(null);
    toast(`방금 기록(${r.code})을 지웠어요.`, { ttl: 5000, action: { label: '되살리기', run: () => restorePlay(r.id) } });
  }

  function onKeyDown(e) {
    if (e.key === 'Enter') {
      if (e.isComposing || e.keyCode === 229) {
        pendingEnter.current = true; // 한글 조합이 끝나면 저장
        return;
      }
      e.preventDefault();
      save();
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      setText('');
      return;
    }
    if (e.key === 'Backspace' && !e.repeat && !e.currentTarget.value) {
      e.preventDefault();
      undo();
    }
  }

  function onCompositionEnd(e) {
    if (!pendingEnter.current) return;
    pendingEnter.current = false;
    const value = e.currentTarget.value;
    setTimeout(() => save(value), 0);
  }

  // 버튼 입력: 줄의 마지막 코드만 다룬다 (붙여 쓴 "2R#3E"면 토스 "3E")
  const { head, last: lastToken } = splitLastCode(text);
  const cur = parseCode(lastToken);
  const parts = looseParts(lastToken);
  const curDone = cur.ok; // 평가까지 끝난 코드
  // 다음 코드를 붙일 때 사이 글자: 서브·공격은 뒤 숫자가 구역으로 읽히니 한 칸 띄운다
  const joiner = curDone && (cur.kind === 'point' || cur.skill === 'S' || cur.skill === 'A') ? ' ' : '';
  function write(next) {
    setText(withAutoSetter(text, next));
    if (!window.matchMedia('(pointer: coarse)').matches) inputRef.current?.focus({ preventScroll: true });
  }
  function setPart(patch) {
    const next = { ...parts, kind: 'touch', ...patch };
    if (next.skill !== 'A') next.skillType = null;
    if (next.skill && !['S', 'A'].includes(next.skill)) next.zone = null;
    write(head + formatCode(next));
  }
  /** 번호: 평가까지 끝난 코드 다음이면 다음 코드를 이어 붙이고, 아직이면 지금 코드의 번호를 바꾼다 */
  function pickJersey(n) {
    if (curDone) write(head + lastToken + joiner + n);
    else setPart({ jersey: parts.jersey === n ? null : n });
  }
  /** 우리·상대: 평가까지 끝난 코드 다음이면 새 코드를 시작한다 */
  function pickTeam(team) {
    if (curDone) write(`${head}${lastToken} ${team === 'them' ? 'a' : ''}`);
    else setPart(team === 'them' ? { team, jersey: null } : { team });
  }
  /** 지우기: 입력 칸 맨 뒤 코드 하나만 지운다 (띄어쓰기로 끝나면 띄어쓰기만) */
  function dropLast() {
    write(head.replace(/[\s,]+$/, ''));
  }

  const hangul = hasHangul(text);
  const roster = court
    ? court.map((n, i) => (n == null ? null : { ...(idx.byNumber.get(n) || { id: `#${n}`, name: '', number: n }), slot: SLOTS[i].label })).filter(Boolean)
    : idx.active.filter((p) => p.number != null).sort((a, b) => a.number - b.number);

  return html`<section class=${cx('card code-entry', disabled && 'is-disabled', padOpen && 'has-pad')} aria-label="코드 입력">
    <div class="code-entry__row">
      <label class="sr-only" for="code-input">기록 코드</label>
      <input
        id="code-input"
        ref=${inputRef}
        class=${cx('code-input', shake && 'is-shake', tokens.length && !allOk && !tokens.every((t) => t.partial) && 'is-bad')}
        type="text"
        inputmode="text"
        autocomplete="off"
        autocorrect="off"
        autocapitalize="off"
        spellcheck=${false}
        enterkeyhint="done"
        placeholder=${disabled ? disabledText : isMatch ? 'aS+ 3R#5E+7A#3 · p' : '3R#5E+7A#3'}
        value=${text}
        disabled=${disabled}
        onInput=${(e) => {
          const v = e.currentTarget.value;
          setText(e.isComposing ? v : withAutoSetter(text, v));
        }}
        onKeyDown=${onKeyDown}
        onCompositionEnd=${onCompositionEnd}
        onAnimationEnd=${() => setShake(false)}
        aria-describedby="code-preview"
      />
      <button type="button" class="btn btn--lg code-entry__erase" onClick=${dropLast} disabled=${disabled || !text.trim()} title="입력 칸 맨 뒤 코드 하나만 지워요" aria-label="마지막 코드 지우기">
        <${Icon} name="backspace" /> <span>지우기</span>
      </button>
      <button type="button" class="btn btn--lg btn--primary code-entry__go" onClick=${() => save()} disabled=${disabled || !allOk}>
        <${Icon} name="check" /> <span>기록</span>
      </button>
    </div>

    <div id="code-preview" class="code-preview" role="status" aria-live="polite">
      ${!tokens.length
        ? last
          ? html`<p class="code-preview__saved"><${Icon} name="check" size=${16} stroke=${2.6} /> 방금:
              ${last.map((l, i) => html`<span key=${i} class="code-preview__item"><code>${l.code}</code> ${l.text}${l.winner ? html` <${WinBadge} team=${l.winner} />` : null}</span>`)}</p>`
          : html`<p class="muted small">${disabled ? disabledText : isMatch ? '번호 → 기술 → 평가 → 구역 순서로 치고 Enter. 상대 팀은 맨 앞에 a를 붙여요. 리시브·토스·공격은 붙여 써도 돼요.' : '번호 → 기술 → 평가 순서로 치고 Enter. 리시브·토스·공격은 3R#5E+7A#3처럼 붙여 써요.'}</p>`
        : tokens.map(
            (t, i) => html`<p key=${i} class=${cx('code-preview__line', t.ok ? 'is-ok' : t.partial ? 'is-partial' : 'is-bad')}>
              <code>${t.ok ? t.code : t.text}</code>
              ${t.ok
                ? html`<span>${describePlay({ ...t, skill_type: t.skillType }, () => t.player)}${t.auto ? ' (서브 순서로 채움)' : ''}</span>
                    ${t.winner ? html`<${WinBadge} team=${t.winner} />` : null}
                    ${t.warn ? html`<span class="code-preview__warn">${t.warn}</span>` : null}`
                : html`<span>${t.error}</span>`}
            </p>`,
          )}
      ${read.pending
        ? html`<p class="code-preview__line is-partial">
            <code>${read.pending}</code>
            <span>세터 ${setter}번 토스 · 평가를 이어서 쳐요. 그냥 Enter면 리시브만 기록해요.</span>
          </p>`
        : null}
      ${hangul ? html`<p class="code-preview__hint"><${Icon} name="key" size=${15} /> 한글 자판도 알아들어요. 한/영 키로 영문으로 바꾸면 더 빨라요.</p>` : null}
    </div>

    <div class="code-entry__tools">
      <div class="code-entry__toggles">
        <button type="button" class="btn btn--sm btn--ghost" aria-expanded=${String(padOpen)} onClick=${() => setPadOpen(!padOpen)}>
          <${Icon} name=${padOpen ? 'close' : 'plus'} size=${16} /> ${padOpen ? '버튼 입력 닫기' : '버튼으로 입력'}
        </button>
        <button type="button" class=${cx('btn btn--sm btn--ghost code-entry__guide', guideOpen && 'is-on')} aria-pressed=${String(guideOpen)} onClick=${() => toggleGuide()} title="코드표 창을 열고 닫아요">
          <${Icon} name="key" size=${16} /> 코드표
        </button>
      </div>
      ${court
        ? html`<label class="check-line">
            <input type="checkbox" checked=${autoSetter} onChange=${(e) => setAutoSetter(e.currentTarget.checked)} />
            <span>리시브 <code>#</code><code>+</code> 다음 세터 자동${setter != null ? html` (<b class="num">${setter}</b>번)` : ' (세터 자리가 비어 있어요)'}</span>
          </label>`
        : null}
      <span class="muted small code-entry__keys">Enter 기록 · Esc 지우기 · 빈 칸에서 ⌫ 되돌리기</span>
    </div>

    ${padOpen
      ? html`<div class="pad">
          ${isMatch
            ? html`<div class="pad__row" role="group" aria-label="팀">
                <span class="pad__label">팀</span>
                <button type="button" class="pad__btn" aria-pressed=${String(parts.team === 'us')} onClick=${() => pickTeam('us')}>우리</button>
                <button type="button" class="pad__btn" aria-pressed=${String(parts.team === 'them')} onClick=${() => pickTeam('them')}>상대 (a)</button>
              </div>`
            : null}
          ${parts.team === 'us' || !isMatch
            ? html`<div class="pad__row pad__row--scroll" role="group" aria-label="선수 등번호">
                <span class="pad__label">번호</span>
                ${roster.map(
                  (p) => html`<button
                    type="button"
                    key=${p.id}
                    class="pad__btn pad__btn--num"
                    aria-pressed=${String(parts.jersey === p.number)}
                    title=${p.name || `${p.number}번`}
                    onClick=${() => pickJersey(p.number)}
                  >
                    <b class="num">${p.number}</b>
                    ${p.name ? html`<span class="pad__name">${p.name}</span>` : null}
                    ${p.slot ? html`<small>(${p.slot})</small>` : null}
                  </button>`,
                )}
              </div>`
            : html`<p class="pad__note muted small">상대 등번호는 키보드로 쳐요. 몰라도 기록할 수 있어요.</p>`}
          <div class="pad__row" role="group" aria-label="기술">
            <span class="pad__label">기술</span>
            ${INPUT_SKILLS.map(
              (s) => html`<button type="button" key=${s} class="pad__btn pad__btn--skill" aria-pressed=${String(parts.skill === s)} onClick=${() => setPart({ skill: s })}>
                <b>${s}</b><small>${SKILL_NAME[s]}</small>
              </button>`,
            )}
            ${parts.skill === 'A'
              ? html`<button type="button" class="pad__btn" aria-pressed=${String(parts.skillType === 'T')} onClick=${() => setPart({ skillType: parts.skillType === 'T' ? null : 'T' })}>
                  <b>T</b><small>팁</small>
                </button>`
              : null}
          </div>
          <div class="pad__row pad__row--effects" role="group" aria-label="평가">
            <span class="pad__label">평가</span>
            ${EFFECTS.map(
              (ef) => html`<button
                type="button"
                key=${ef}
                class=${cx('pad__btn pad__btn--effect', `tone-${effectTone(ef)}`)}
                aria-pressed=${String(parts.effect === ef)}
                onClick=${() => setPart({ effect: ef })}
              >
                <b>${ef}</b><small>${parts.skill ? EFFECT_NAME[parts.skill][ef] : EFFECT_SHORT[ef]}</small>
              </button>`,
            )}
          </div>
          ${parts.skill === 'S' || parts.skill === 'A'
            ? html`<div class="pad__row" role="group" aria-label="떨어진 구역 (상대 코트, 도어락 번호)">
                <span class="pad__label">구역</span>
                <div class="pad__zones">
                  ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(
                    (z) => html`<button type="button" key=${z} class="pad__zone num" aria-pressed=${String(parts.zone === z)} onClick=${() => setPart({ zone: parts.zone === z ? null : z })}>${z}</button>`,
                  )}
                </div>
                <span class="muted small">상대 코트 · 왼쪽 위가 1번 · 몰라도 돼요</span>
              </div>`
            : null}
          ${isMatch
            ? html`<div class="pad__row" role="group" aria-label="득점만 기록">
                <span class="pad__label">득점만</span>
                <button type="button" class="pad__btn pad__btn--point is-us" onClick=${() => savePoint('us')} disabled=${disabled}>우리 +1 <small>p</small></button>
                <button type="button" class="pad__btn pad__btn--point is-them" onClick=${() => savePoint('them')} disabled=${disabled}>상대 +1 <small>ap</small></button>
              </div>`
            : null}
        </div>`
      : null}

    <div class="action-bar code-entry__bar" role="group" aria-label="기록 버튼">
      <button type="button" class="btn btn--lg action-bar__undo" onClick=${undo} disabled=${disabled} title="이 기기에서 마지막으로 기록한 코드를 지워요">
        <${Icon} name="undo" /> <span>되돌리기</span>
      </button>
      <button type="button" class="btn btn--lg btn--primary action-bar__go" onClick=${() => save()} disabled=${disabled || !allOk}>
        <${Icon} name="check" /> ${allOk ? `기록 (${tokens.map((t) => t.code).join(' ')})` : '코드를 입력해 주세요'}
      </button>
    </div>
    ${guideOpen ? html`<${Portal}><${GuideWindow} isMatch=${isMatch} onClose=${() => toggleGuide(false)} /></${Portal}>` : null}
  </section>`;
}

/** 창 위치를 화면 안으로 (머리 줄은 늘 보이게) */
function clampPos({ x, y }, w, h) {
  const maxX = Math.max(8, window.innerWidth - w - 8);
  const maxY = Math.max(8, window.innerHeight - Math.min(h, 56) - 8);
  return { x: Math.round(Math.min(Math.max(8, x), maxX)), y: Math.round(Math.min(Math.max(8, y), maxY)) };
}

/**
 * 코드표 창: 버튼으로 열고 닫고, 머리 줄을 끌어 원하는 곳에 둔다 (위치 기억).
 * 휴대폰 폭에서는 화면 아래에 붙는다.
 */
function GuideWindow({ isMatch, onClose }) {
  const ref = useRef(null);
  const drag = useRef(null);
  const [pos, setPos] = useState(() => {
    const p = readGuidePref();
    return p.x != null && p.y != null ? { x: p.x, y: p.y } : null;
  });
  const posRef = useRef(pos);
  posRef.current = pos;

  useLayoutEffect(() => {
    function fit() {
      const el = ref.current;
      if (!el) return;
      const main = document.querySelector('.page')?.getBoundingClientRect();
      // 처음 열 때는 본문 왼쪽 아래쪽(코트 그림 위)에 둔다
      const start = posRef.current || { x: (main?.left ?? 0) + 24, y: window.innerHeight - el.offsetHeight - 24 };
      setPos(clampPos(start, el.offsetWidth, el.offsetHeight));
    }
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);

  const docked = () => window.matchMedia('(max-width: 767px)').matches;
  function move(next) {
    const el = ref.current;
    setPos(clampPos(next, el.offsetWidth, el.offsetHeight));
  }
  function onDown(e) {
    if (e.button !== 0 || docked() || e.target.closest('button')) return;
    const r = ref.current.getBoundingClientRect();
    drag.current = { dx: e.clientX - r.left, dy: e.clientY - r.top };
    e.currentTarget.setPointerCapture(e.pointerId);
    e.preventDefault();
  }
  function onMove(e) {
    if (drag.current) move({ x: e.clientX - drag.current.dx, y: e.clientY - drag.current.dy });
  }
  function onUp() {
    if (!drag.current) return;
    drag.current = null;
    if (posRef.current) saveGuidePref(posRef.current);
  }
  function onKey(e) {
    const step = e.shiftKey ? 48 : 16;
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!d || !posRef.current || docked()) return;
    e.preventDefault();
    move({ x: posRef.current.x + d[0], y: posRef.current.y + d[1] });
    setTimeout(() => posRef.current && saveGuidePref(posRef.current), 0);
  }

  return html`<section
    class=${cx('guide-win', !pos && 'is-measuring')}
    role="dialog"
    aria-modal="false"
    aria-labelledby="guide-win-title"
    ref=${ref}
    style=${pos ? `left:${pos.x}px;top:${pos.y}px` : ''}
  >
    <div
      class="guide-win__bar"
      tabindex="0"
      title="끌어서 옮겨요 (방향키로도 옮겨요)"
      onPointerDown=${onDown}
      onPointerMove=${onMove}
      onPointerUp=${onUp}
      onPointerCancel=${onUp}
      onKeyDown=${onKey}
    >
      <${Icon} name="grip" size=${18} stroke=${3.2} />
      <h2 class="guide-win__title" id="guide-win-title"><${Icon} name="key" size=${17} /> 코드표</h2>
      <span class="guide-win__hint muted small">끌어서 옮겨요</span>
      <button type="button" class="btn btn--ghost btn--icon" aria-label="코드표 닫기" onClick=${onClose}><${Icon} name="close" /></button>
    </div>
    <div class="guide-win__body"><${CodeGuide} isMatch=${isMatch} bare /></div>
  </section>`;
}

export function WinBadge({ team }) {
  return html`<span class=${cx('win-badge', team === 'us' ? 'is-us' : 'is-them')}>${team === 'us' ? '우리 +1' : '상대 +1'}</span>`;
}

/** 기록 한 줄 */
export function PlayRow({ p, playerOf, canEdit }) {
  const deleted = Boolean(p.deleted_at);
  const tone = p.kind === 'touch' ? effectTone(p.effect) : p.kind === 'point' ? (p.team === 'us' ? 'top' : 'bad') : 'mid';
  return html`<li class=${cx('play-row', deleted && 'is-deleted', p.team === 'them' && 'is-them')}>
    <code class=${cx('play-row__code', `tone-${tone}`)}>${p.code}</code>
    <span class="play-row__main">
      <b>${deleted ? `지운 기록 · ${describePlay(p, playerOf)}` : describePlay(p, playerOf)}</b>
      <span class="play-row__meta">${fmtTime(p.occurred_at)}${p.set_no ? ` · ${p.set_no}세트` : ''}</span>
    </span>
    ${deleted ? null : html`<${RowSync} state=${p._sync} />`}
    ${canEdit
      ? deleted
        ? html`<button type="button" class="btn btn--sm btn--ghost" onClick=${() => restorePlay(p.id)}>되살리기</button>`
        : html`<button
            type="button"
            class="btn btn--sm btn--ghost btn--icon play-row__del"
            aria-label=${`${p.code} 기록 지우기`}
            title="지우기"
            onClick=${() => {
              softDeletePlay(p.id);
              toast(`${p.code} 기록을 지웠어요.`, { action: { label: '되살리기', run: () => restorePlay(p.id) }, ttl: 5000 });
            }}
          ><${Icon} name="x" size=${18} /></button>`
      : null}
  </li>`;
}

/** 경기 흐름: 랠리별로 묶어서 최근 것부터 */
export function RallyFeed({ set, playerOf, canEdit, limit = 40 }) {
  if (!set || !set.rallies.length) {
    return html`<p class="muted small">아직 이 세트 기록이 없어요. ${canEdit ? '첫 서브부터 코드로 기록해 보세요.' : ''}</p>`;
  }
  const rallies = set.rallies.slice(-limit).reverse();
  return html`<ol class="rally-feed">
    ${rallies.map(
      (r) => html`<li key=${r.no} class=${cx('rally', r.winner && `won-${r.winner}`)}>
        <div class="rally__head">
          <span class="rally__no num">${r.no}</span>
          <span class="rally__serve">
            ${r.serving === 'us' ? `우리 서브${r.serverJersey != null ? ` · ${r.serverJersey}번` : ''}` : r.serving === 'them' ? '상대 서브' : '서브 팀 모름'}
          </span>
          ${r.winner
            ? html`<span class="rally__result"><${WinBadge} team=${r.winner} /><b class="num">${r.score.us}:${r.score.them}</b></span>`
            : html`<span class="rally__result muted small">${r.unfinished ? '점수가 빠졌어요' : '진행 중'}</span>`}
        </div>
        <ol class="play-list">
          ${[...r.plays].reverse().map((p) => html`<${PlayRow} key=${p.id} p=${p} playerOf=${playerOf} canEdit=${canEdit} />`)}
        </ol>
      </li>`,
    )}
  </ol>`;
}

/** 지운 기록 (되살리기용) */
export function DeletedPlays({ plays, playerOf, canEdit }) {
  const [open, setOpen] = useState(false);
  const list = plays.filter((p) => p.deleted_at).slice(-20).reverse();
  if (!list.length) return null;
  return html`<div class="deleted-plays">
    <button type="button" class="btn btn--sm btn--ghost" aria-expanded=${String(open)} onClick=${() => setOpen(!open)}>
      <${Icon} name=${open ? 'close' : 'undo'} size=${16} /> 지운 기록 ${list.length}개 ${open ? '닫기' : '보기'}
    </button>
    ${open ? html`<ol class="play-list">${list.map((p) => html`<${PlayRow} key=${p.id} p=${p} playerOf=${playerOf} canEdit=${canEdit} />`)}</ol>` : null}
  </div>`;
}

// 코드표 칸에 넣을 짧은 말
const CELL = {
  S: ['에이스', '좋음', '보통', '쉬움', '바로 넘어옴', '실패'],
  R: ['완벽', '좋음', '보통', '나쁨', '넘어감', '실패'],
  E: ['완벽', '좋음', '보통', '나쁨', '넘어감', '범실'],
  A: ['득점', '좋음', '막히고 이어감', '쉽게 받힘', '블로킹당함', '범실'],
  B: ['득점', '좋음', '보통', '나쁨', '맞고 밖으로', '범실'],
  D: ['완벽', '좋음', '보통', '나쁨', '넘어감', '실패'],
  F: ['완벽', '좋음', '보통', '나쁨', '넘어감', '실패'],
};

/** 코드표 */
/** 코드표. bare면 카드 테두리와 제목 없이 (코드표 창 안에서) */
export function CodeGuide({ isMatch, bare = false }) {
  return html`<section class=${cx('code-guide', !bare && 'card card--pad')} aria-labelledby=${bare ? 'guide-win-title' : 'guide-title'}>
    ${bare
      ? null
      : html`<div class="card__head">
          <h2 class="card__title" id="guide-title"><${Icon} name="key" /> 코드표</h2>
          <span class="muted small">대소문자 상관없어요</span>
        </div>`}
    <p class="code-guide__shape">
      ${isMatch ? html`<span class="tok tok--opt">a</span>` : null}
      <span class="tok">번호</span><span class="tok tok--key">기술</span><span class="tok tok--opt">T</span><span class="tok tok--key">평가</span><span class="tok tok--opt">구역</span>
      ${bare ? html`<span class="muted small code-guide__case">대소문자 상관없어요</span>` : null}
    </p>
    <div class="table-scroll">
      <table class="table code-guide__table">
        <thead>
          <tr><th>기술</th>${EFFECTS.map((e) => html`<th key=${e} class=${`tone-${effectTone(e)}`}><code>${e}</code></th>`)}</tr>
        </thead>
        <tbody>
          ${INPUT_SKILLS.map(
            (s) => html`<tr key=${s}>
              <th scope="row"><code>${s}</code> ${SKILL_NAME[s]}</th>
              ${CELL[s].map((c, i) => html`<td key=${i}>${c}</td>`)}
            </tr>`,
          )}
        </tbody>
      </table>
    </div>
    <ul class="code-guide__ex">
      <li><code>7S#3</code> 7번 서브 득점, 3번 구역</li>
      <li><code>5R+</code> 5번 좋은 리시브</li>
      <li><code>3E#</code> 3번 완벽한 토스</li>
      <li><code>12AT#</code> 12번 팁 득점</li>
      <li><code>3R#5E+7A#3</code> 붙여 쓰면 리시브 → 토스 → 공격이 한 번에 (연계 통계에 쓰여요)</li>
      <li><code>3R#</code>까지 치면 세터 번호와 <code>E</code>가 저절로 들어가요 (체크박스로 끄기)</li>
      ${isMatch
        ? html`<li><code>a8A#</code> 상대 8번 공격 득점</li>
            <li><code>S+</code> 우리 서브 (번호는 서브 순서로 채움)</li>
            <li><code>p</code> / <code>ap</code> 원인 없이 우리 / 상대 득점</li>
            <li><code>a5S+ 7R-</code> 띄어 써도 한 번에 두 개</li>`
        : null}
    </ul>
    ${isMatch
      ? html`<p class="muted small">
          점수는 코드로 자동 계산해요. 득점: <code>S#</code> <code>A#</code> <code>B#</code>. 실점: <code>=</code> 실패, 공격 <code>/</code> 블로킹당함, 블로킹 <code>/</code> 맞고 밖으로.
          상대 서브 득점과 우리 리시브 실패처럼 같은 점수를 두 팀 쪽에서 다 적어도 한 번만 세요.
        </p>`
      : null}
    <p class="muted small">서브·공격 뒤의 숫자 하나는 구역이에요. 공격 다음에 다른 코드를 이어 칠 때는 한 칸 띄어 쓰면 헷갈리지 않아요. 코트에 배치된 선수 번호만 받아요.</p>
  </section>`;
}

// ---------------------------------------------------------------------------
// 통계 부품 (C 등급: 비율은 언제나 횟수와 함께)
// ---------------------------------------------------------------------------
/** 팀 기술별 기록 */
export function SkillTeamTable({ counts }) {
  const used = SKILLS.filter((s) => counts[s].n > 0);
  if (!used.length) return html`<p class="muted small">아직 기록이 없어요.</p>`;
  return html`<div class="table-scroll">
    <table class="table skill-table">
      <thead>
        <tr>
          <th>기술</th><th class="r">횟수</th>
          ${EFFECTS.map((e) => html`<th key=${e} class=${cx('r', `tone-${effectTone(e)}`)}><code>${e}</code></th>`)}
          <th>핵심</th>
        </tr>
      </thead>
      <tbody>
        ${used.map((s) => {
          const c = counts[s];
          const keys = skillKeyRates(c, s);
          return html`<tr key=${s}>
            <th scope="row"><code>${s}</code> ${SKILL_NAME[s]}</th>
            <td class="r num">${c.n}</td>
            ${EFFECTS.map((e) => html`<td key=${e} class="r num">${c[e] || html`<span class="muted">·</span>`}</td>`)}
            <td class="skill-table__key">
              ${keys.map((k, i) => html`<span key=${i} class=${cx('key-rate', k.bad && k.num > 0 && 'is-bad')}>${k.label} <b class="tabular">${rateText(k.num, k.den)}</b></span>`)}
              ${s === 'A' && c.n ? html`<span class="key-rate">공격 효율 <b class="tabular">${pct(c['#'] - c['='] - c['/'], c.n)}</b></span>` : null}
              ${s === 'A' && c.tip ? html`<span class="key-rate">팁 <b class="tabular">${c.tip}번 · 득점 ${c.tipPts}</b></span>` : null}
            </td>
          </tr>`;
        })}
      </tbody>
    </table>
  </div>`;
}

function cellOf(c, parts) {
  if (!c.n) return html`<span class="muted">–</span>`;
  return html`<span class="pcell"><b class="num">${c.n}</b>${parts.map((x, i) => html`<small key=${i} class=${x.bad ? 'is-bad' : ''}>${x.text}</small>`)}</span>`;
}

/** 선수별 기술 기록 */
export function PlayerSkillTable({ rows }) {
  if (!rows.length) return html`<p class="muted small">아직 선수 기록이 없어요.</p>`;
  return html`<div class="table-scroll">
    <table class="table player-skill-table">
      <thead>
        <tr><th>선수</th><th>서브</th><th>리시브</th><th>토스</th><th>공격</th><th>블로킹</th><th>${rows.some((r) => r.skills.F.n) ? '디그·프리볼' : '디그'}</th></tr>
      </thead>
      <tbody>
        ${rows.map((r) => {
          const k = r.skills;
          const dig = { n: k.D.n + k.F.n, ok: k.D['#'] + k.D['+'] + k.D['!'] + k.F['#'] + k.F['+'] + k.F['!'] };
          const eff = attackEfficiency(k.A);
          return html`<tr key=${r.key}>
            <th scope="row"><span class="ptable-name"><b class="num">${r.number ?? '–'}</b> ${r.player ? r.player.name : r.name}</span></th>
            <td>${cellOf(k.S, [{ text: `득점 ${k.S['#']}` }, { text: `실패 ${k.S['=']}`, bad: k.S['='] > 0 }])}</td>
            <td>${cellOf(k.R, [{ text: `좋음 ${pct(k.R['#'] + k.R['+'], k.R.n)}` }, { text: `실패 ${k.R['=']}`, bad: k.R['='] > 0 }])}</td>
            <td>${cellOf(k.E, [{ text: `좋음 ${pct(k.E['#'] + k.E['+'], k.E.n)}` }, { text: `범실 ${k.E['=']}`, bad: k.E['='] > 0 }])}</td>
            <td>${cellOf(k.A, [{ text: `득점 ${k.A['#']}` }, { text: `효율 ${eff == null ? '–' : `${Math.round(eff * 100)}%`}` }, { text: `범실 ${k.A['='] + k.A['/']}`, bad: k.A['='] + k.A['/'] > 0 }])}</td>
            <td>${cellOf(k.B, [{ text: `득점 ${k.B['#']}` }])}</td>
            <td>${dig.n ? html`<span class="pcell"><b class="num">${dig.n}</b><small>살림 ${pct(dig.ok, dig.n)}</small></span>` : html`<span class="muted">–</span>`}</td>
          </tr>`;
        })}
      </tbody>
    </table>
  </div>
  <p class="muted small table-note">좋음 = 평가 # 또는 +. 공격 효율 = (득점 − 범실 − 블로킹당함) ÷ 공격 수. 살림 = #, +, ! 평가.</p>`;
}

/** 득점 방법 / 실점 원인 막대 */
export function SourceBars({ title, items, tone }) {
  const total = items.reduce((a, b) => a + b.n, 0);
  const max = Math.max(1, ...items.map((i) => i.n));
  return html`<div class="source">
    <div class="source__head"><h3>${title}</h3><b class="num">${total}점</b></div>
    ${items.length
      ? html`<ul class="source__list">
          ${items.map(
            (i) => html`<li key=${i.label}>
              <span class="source__label">${i.label}</span>
              <span class="source__bar"><i class=${`is-${tone}`} style=${`transform:scaleX(${i.n / max})`}></i></span>
              <span class="source__n tabular">${i.n} <small>${pct(i.n, total)}</small></span>
            </li>`,
          )}
        </ul>`
      : html`<p class="muted small">아직 없어요.</p>`}
  </div>`;
}

/** 눈에 띄는 점 (약점 찾기). 숫자가 적으면 말하지 않는다. */
export function findInsights({ counts, rows, sources }) {
  const out = [];
  if (sources) {
    const lossTotal = sources.loss.reduce((a, b) => a + b.n, 0);
    const topLoss = sources.loss.filter((x) => !UNKNOWN_REASONS.has(x.label)).sort((a, b) => b.n - a.n)[0];
    if (topLoss && lossTotal >= 5) out.push({ tone: 'bad', text: `실점 원인 1위는 ${topLoss.label}이에요: ${topLoss.n}점 (실점 ${lossTotal}점 중 ${pct(topLoss.n, lossTotal)}).` });
    const winTotal = sources.win.reduce((a, b) => a + b.n, 0);
    const topWin = sources.win.filter((x) => !UNKNOWN_REASONS.has(x.label)).sort((a, b) => b.n - a.n)[0];
    if (topWin && winTotal >= 5) out.push({ tone: 'good', text: `가장 많이 낸 점수는 ${topWin.label}: ${topWin.n}점 (득점 ${winTotal}점 중 ${pct(topWin.n, winTotal)}).` });
  }
  const rec = rows.filter((r) => r.skills.R.n >= 5).map((r) => ({ r, good: (r.skills.R['#'] + r.skills.R['+']) / r.skills.R.n }));
  if (rec.length >= 2) {
    const low = rec.sort((a, b) => a.good - b.good)[0];
    const c = low.r.skills.R;
    out.push({ tone: 'bad', text: `리시브 연습이 더 필요한 선수: ${low.r.number ?? ''}번 ${low.r.player?.name || low.r.name}, 좋은 리시브 ${rateText(c['#'] + c['+'], c.n)}.` });
  }
  const atk = rows.filter((r) => r.skills.A['#'] > 0).sort((a, b) => b.skills.A['#'] - a.skills.A['#'])[0];
  if (atk && atk.skills.A['#'] >= 3) out.push({ tone: 'good', text: `공격 득점이 가장 많은 선수: ${atk.number ?? ''}번 ${atk.player?.name || atk.name}, ${atk.skills.A['#']}점 (공격 ${atk.skills.A.n}번).` });
  const srvErr = rows.filter((r) => r.skills.S['='] >= 3).sort((a, b) => b.skills.S['='] - a.skills.S['='])[0];
  if (srvErr) out.push({ tone: 'bad', text: `서브 실패가 많은 선수: ${srvErr.number ?? ''}번 ${srvErr.player?.name || srvErr.name}, ${rateText(srvErr.skills.S['='], srvErr.skills.S.n)}.` });
  if (counts && counts.E.n >= 5) {
    const c = counts.E;
    out.push({ tone: 'mid', text: `토스 ${c.n}번 중 좋은 토스(#+)는 ${rateText(c['#'] + c['+'], c.n)}.` });
  }
  return out.slice(0, 4);
}

export function Insights({ items }) {
  if (!items.length) return html`<p class="muted small">기록이 조금 더 모이면 약한 부분과 잘한 부분을 짚어 줄게요.</p>`;
  return html`<ul class="insights">
    ${items.map((i, n) => html`<li key=${n} class=${`is-${i.tone}`}><${Icon} name=${i.tone === 'good' ? 'sparkle' : i.tone === 'bad' ? 'alert' : 'chart'} size=${18} /><span>${i.text}</span></li>`)}
  </ul>`;
}

// ---------------------------------------------------------------------------
// 연계 통계: 리시브 → 토스 → 공격
// ---------------------------------------------------------------------------
const EFFECT_ORDER = ['#', '+', '!', '-'];

export function LinkStatsCard({ plays, players }) {
  const st = useMemo(() => linkStats(plays, players), [plays, players]);
  const maxN = Math.max(1, ...st.dist.map((d) => d.n));
  return html`<section class="card card--pad link-stats" aria-labelledby="link-title">
    <div class="card__head">
      <h2 class="card__title" id="link-title"><${Icon} name="target" /> 연계 (리시브 → 토스 → 공격)</h2>
      <span class="muted small">공격 ${st.totalAttacks}번 중 토스와 이어진 공격 ${st.linked}번</span>
    </div>
    ${!st.linked
      ? html`<p class="muted small">리시브·토스·공격을 <code>3R#5E+7A#3</code>처럼 이어서 기록하면 여기에 토스 분배와 연계 성공률이 나와요.</p>`
      : html`<div class="link-stats__grid">
          <div>
            <h3 class="link-stats__sub">토스 분배 (누구에게 올렸나)</h3>
            <ul class="bars">
              ${st.dist.map(
                (d) => html`<li key=${d.key} class="bars__row">
                  <span class="bars__label"><b class="num">${d.number ?? '?'}</b> ${d.name}</span>
                  <span class="bars__track"><span class="bars__fill" style=${`width:${(d.n / maxN) * 100}%`}></span></span>
                  <span class="bars__value num">${d.n} <small>${pct(d.n, st.linked)}</small></span>
                  <span class="bars__extra small">득점 ${rateText(d.kill, d.n)}</span>
                </li>`,
              )}
            </ul>
          </div>
          <div>
            <h3 class="link-stats__sub">첫 터치(리시브·디그) 평가별 공격 득점률</h3>
            <${LinkTable} rows=${st.byFirst} />
            <h3 class="link-stats__sub">토스 평가별 공격 득점률</h3>
            <${LinkTable} rows=${st.bySet} />
          </div>
        </div>`}
    ${st.zones.length
      ? html`<h3 class="link-stats__sub">공격수별 떨어진 구역 (상대 코트, 도어락 번호)</h3>
          <ul class="zone-list">
            ${st.zones.map((z) => {
              const top = Object.entries(z.zones).sort((a, b) => b[1] - a[1]);
              return html`<li key=${z.key}><b class="num">${z.number ?? '?'}</b> ${z.name}
                <span class="muted small">${top.map(([zone, n]) => `${zone}번 ${n}회`).join(' · ')}</span></li>`;
            })}
          </ul>`
      : null}
  </section>`;
}

function LinkTable({ rows }) {
  const used = EFFECT_ORDER.filter((e) => rows[e].n > 0);
  if (!used.length) return html`<p class="muted small">아직 이어진 기록이 없어요.</p>`;
  return html`<table class="table link-table">
    <thead><tr><th>평가</th><th class="r">공격</th><th class="r">득점률</th><th class="r">범실·막힘</th></tr></thead>
    <tbody>
      ${used.map(
        (e) => html`<tr key=${e}>
          <th scope="row"><code class=${`tone-${effectTone(e)}`}>${e}</code> ${EFFECT_SHORT[e]}</th>
          <td class="r num">${rows[e].n}</td>
          <td class="r">${rateText(rows[e].kill, rows[e].n)}</td>
          <td class="r">${rateText(rows[e].err, rows[e].n)}</td>
        </tr>`,
      )}
    </tbody>
  </table>`;
}
