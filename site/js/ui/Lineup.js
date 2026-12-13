// 코트 배치 (9인제 선발 배치·재배치·교체)
// 우리 코트 반쪽(9m × 9m)을 실제 비율로 그리고, 9자리에 유니폼을 놓는다.
//   앞줄(어택라인 앞): 센터, 세터
//   가운데: 레프트, 앞차, 백차, 라이트
//   뒷줄: 레프트백, 센터백, 라이트백
// 고르는 방법: 벤치 선수 누르기 → 자리 누르기. 코트 선수끼리 누르면 자리를 바꾼다.
import { useState } from 'preact/hooks';
import { html, cx } from '../lib/html.js';
import { Icon } from './icons.js';
import { Jersey } from './Jersey.js';
import { SLOTS, SETTER_SLOT, normalizeLineup, lineupChanges, lineupCount } from '../lib/scout.js';
import { callName } from '../lib/util.js';

// 코트 밖 여유(m): 옆 1.2, 네트 쪽 1.4, 뒤 1.8
const VIEW = { x: -1.2, y: -1.4, w: 11.4, h: 12.2 };
const pctX = (x) => `${((x - VIEW.x) / VIEW.w) * 100}%`;
const pctY = (y) => `${((y - VIEW.y) / VIEW.h) * 100}%`;

function CourtLines() {
  return html`<svg class="lineup-court__lines" viewBox=${`${VIEW.x} ${VIEW.y} ${VIEW.w} ${VIEW.h}`} aria-hidden="true" preserveAspectRatio="none">
    <rect x=${VIEW.x} y=${VIEW.y} width=${VIEW.w} height=${VIEW.h} fill="var(--court-free)" />
    <rect x="0" y="0" width="9" height="9" fill="var(--court-floor)" stroke="var(--court-line)" stroke-width="0.08" />
    <line x1="0" y1="3" x2="9" y2="3" stroke="var(--court-line)" stroke-width="0.06" />
    <rect x="-0.6" y="-0.32" width="10.2" height="0.32" fill="var(--net)" />
    <rect x="-0.08" y="-0.9" width="0.08" height="0.9" fill="#E11D48" />
    <rect x="9" y="-0.9" width="0.08" height="0.9" fill="#E11D48" />
  </svg>`;
}

/**
 * 코트 그림 + 자리 버튼 (보여 주기만 할 때는 onSlot 없이)
 * @param {{lineup:Array, byNumber:Map, selectedSlot?:number|null, onSlot?:(i:number)=>void, highlight?:Set<number>, compact?:boolean}} props
 */
export function LineupCourt({ lineup, byNumber, selectedSlot = null, onSlot, highlight, compact = false }) {
  const l = normalizeLineup(lineup);
  return html`<div class=${cx('lineup-court', compact && 'is-compact')} style=${`aspect-ratio:${VIEW.w}/${VIEW.h}`}>
    <${CourtLines} />
    <span class="lineup-court__net">네트</span>
    <span class="lineup-court__attack">어택라인 3m</span>
    ${SLOTS.map((s, i) => {
      const n = l[i];
      const p = n != null ? byNumber.get(n) : null;
      const name = p ? callName(p.name) : n != null ? '명단 밖' : '';
      const label = `${s.label} 자리${n != null ? `, ${n}번 ${p ? p.name : ''}` : ', 비어 있음'}`;
      const Tag = onSlot ? 'button' : 'div';
      return html`<${Tag}
        key=${s.key}
        type=${onSlot ? 'button' : undefined}
        class=${cx('lineup-slot', n == null && 'is-empty', i === SETTER_SLOT && 'is-setter', selectedSlot === i && 'is-selected', highlight?.has(i) && 'is-changed')}
        style=${`left:${pctX(s.x)};top:${pctY(s.y)}`}
        onClick=${onSlot ? () => onSlot(i) : undefined}
        aria-pressed=${onSlot ? String(selectedSlot === i) : undefined}
        aria-label=${label}
        title=${label}
      >
        ${n != null
          ? html`<${Jersey} number=${n} name=${p?.name} size=${compact ? 34 : 44} selected=${selectedSlot === i} />`
          : html`<span class="lineup-slot__empty" aria-hidden="true"><${Icon} name="plus" size=${16} /></span>`}
        <span class="lineup-slot__pos">${s.label}</span>
        ${name ? html`<span class="lineup-slot__name">${name}</span>` : null}
      </${Tag}>`;
    })}
  </div>`;
}

/** 배치 고치기 상태 (자리·벤치 누르기 규칙) */
export function useLineupDraft(initial) {
  const [draft, setDraft] = useState(() => normalizeLineup(initial));
  const [sel, setSel] = useState(null); // {slot:i} 또는 {bench:number}

  function tapSlot(i) {
    const next = [...draft];
    if (sel?.bench != null) {
      next[i] = sel.bench; // 원래 있던 선수는 벤치로
      setDraft(next);
      setSel(null);
      return;
    }
    if (sel?.slot != null) {
      if (sel.slot !== i) {
        [next[i], next[sel.slot]] = [next[sel.slot], next[i]];
        setDraft(next);
      }
      setSel(null);
      return;
    }
    if (draft[i] != null) setSel({ slot: i });
  }

  function tapBench(number) {
    if (sel?.slot != null) {
      const next = [...draft];
      next[sel.slot] = number;
      setDraft(next);
      setSel(null);
      return;
    }
    if (sel?.bench === number) {
      setSel(null);
      return;
    }
    // 빈자리가 하나뿐이면 바로 넣는다
    const empty = draft.map((n, i) => (n == null ? i : -1)).filter((i) => i >= 0);
    if (empty.length === 1) {
      const next = [...draft];
      next[empty[0]] = number;
      setDraft(next);
      setSel(null);
      return;
    }
    setSel({ bench: number });
  }

  function clearSlot() {
    if (sel?.slot == null) return;
    const next = [...draft];
    next[sel.slot] = null;
    setDraft(next);
    setSel(null);
  }

  return { draft, setDraft, sel, setSel, tapSlot, tapBench, clearSlot };
}

/** 벤치 (코트에 없는 선수) */
export function Bench({ roster, onCourt, selected, onPick, label = '벤치', hint }) {
  const bench = roster.filter((p) => p.number != null && !onCourt.has(p.number));
  return html`<div class="lineup-bench" role="group" aria-label=${label}>
    <div class="lineup-bench__head">
      <span class="lineup-bench__title">${label}</span>
      ${hint ? html`<span class="muted small">${hint}</span>` : null}
    </div>
    ${bench.length
      ? html`<div class="lineup-bench__list">
          ${bench.map(
            (p) => html`<button
              type="button"
              key=${p.id}
              class=${cx('lineup-bench__btn', selected === p.number && 'is-selected')}
              aria-pressed=${String(selected === p.number)}
              onClick=${() => onPick(p.number)}
              title=${p.name}
            >
              <${Jersey} number=${p.number} name=${p.name} size=${36} selected=${selected === p.number} />
              <span>${callName(p.name)}</span>
            </button>`,
          )}
        </div>`
      : html`<p class="muted small">모든 선수가 코트에 있어요.</p>`}
  </div>`;
}

/**
 * 배치 고치기 (코트 + 벤치 + 안내). 저장 버튼은 부모가 둔다.
 */
export function LineupEditor({ draftState, roster, byNumber }) {
  const { draft, sel, tapSlot, tapBench, clearSlot } = draftState;
  const onCourt = new Set(draft.filter((n) => n != null));
  const count = onCourt.size;
  const step =
    sel?.bench != null
      ? `${sel.bench}번을 넣을 자리를 눌러요.`
      : sel?.slot != null
        ? `${SLOTS[sel.slot].label} 자리를 골랐어요. 다른 자리를 누르면 서로 바꾸고, 벤치 선수를 누르면 교체돼요.`
        : count < SLOTS.length
          ? '① 벤치 선수 누르기 → ② 자리 누르기'
          : '9자리를 다 채웠어요. 자리를 바꾸려면 코트 선수를 차례로 눌러요.';
  return html`<div class="lineup-editor">
    <${LineupCourt} lineup=${draft} byNumber=${byNumber} selectedSlot=${sel?.slot ?? null} onSlot=${tapSlot} />
    <div class="lineup-editor__side">
      <p class="lineup-editor__step" role="status"><${Icon} name="target" size=${16} /> ${step}</p>
      ${sel?.slot != null && draft[sel.slot] != null
        ? html`<button type="button" class="btn btn--sm btn--ghost" onClick=${clearSlot}><${Icon} name="close" size=${16} /> ${draft[sel.slot]}번 벤치로 빼기</button>`
        : null}
      <${Bench} roster=${roster} onCourt=${onCourt} selected=${sel?.bench ?? null} onPick=${tapBench} hint=${`코트 ${count}/9명`} />
    </div>
  </div>`;
}

/** 교체 코드 글자: "교체 7→11, 3→14" */
export function subCode(before, after) {
  const ch = lineupChanges(before, after).filter((c) => c.out != null || c.in != null);
  const text = ch.map((c) => `${c.out ?? '빈자리'}→${c.in ?? '빈자리'}`).join(', ');
  return `교체 ${text}`.slice(0, 40);
}

/**
 * 배치 카드: 지금 배치 보기 / 재배치 / 교체
 * @param {{saved:Array|null, roster:Array, byNumber:Map, canEdit:boolean, allowSub?:boolean,
 *          onSave:(lineup:Array, reason:'start'|'change'|'sub', code:string)=>void,
 *          title?:string, note?:any, startOpen?:boolean, seed?:Array|null}} props
 * seed: 저장된 배치가 없을 때 처음 채워 둘 배치(예: 지난번 배치)
 */
export function LineupCard({ saved, roster, byNumber, canEdit, allowSub = false, onSave, title = '코트 배치', note, startOpen = false, seed = null }) {
  const hasSaved = Array.isArray(saved) && lineupCount(saved) > 0;
  const [mode, setMode] = useState(!hasSaved && canEdit ? 'edit' : startOpen && canEdit ? 'edit' : 'view');
  const [open, setOpen] = useState(!hasSaved || startOpen);
  const draftState = useLineupDraft(hasSaved ? saved : seed);
  const [subOut, setSubOut] = useState(null); // 교체: 나갈 자리

  function begin(next) {
    draftState.setDraft(normalizeLineup(hasSaved ? saved : seed));
    draftState.setSel(null);
    setSubOut(null);
    setMode(next);
    setOpen(true);
  }

  function finish() {
    const l = draftState.draft;
    if (!lineupCount(l)) return;
    onSave(l, hasSaved ? 'change' : 'start', hasSaved ? '재배치' : '배치');
    setMode('view');
  }

  function pickSubIn(number) {
    if (subOut == null) return;
    const next = normalizeLineup(saved);
    const before = normalizeLineup(saved);
    next[subOut] = number;
    onSave(next, 'sub', subCode(before, next));
    setSubOut(null);
    setMode('view');
  }

  const savedSet = new Set(normalizeLineup(saved).filter((n) => n != null));
  const count = savedSet.size;

  return html`<section class=${cx('card card--pad lineup-card', `is-${mode}`)} aria-labelledby="lineup-title">
    <div class="card__head">
      <h2 class="card__title" id="lineup-title"><${Icon} name="people" /> ${title}
        ${hasSaved && mode === 'view' ? html`<span class="chip chip--line">${count}명</span>` : null}
      </h2>
      ${mode === 'view'
        ? html`<div class="row row--wrap">
            ${hasSaved ? html`<button type="button" class="btn btn--sm btn--ghost" aria-expanded=${String(open)} onClick=${() => setOpen(!open)}>${open ? '접기' : '코트 보기'}</button>` : null}
            ${canEdit && allowSub && hasSaved ? html`<button type="button" class="btn btn--sm" onClick=${() => begin('sub')}><${Icon} name="refresh" size=${16} /> 교체</button>` : null}
            ${canEdit && hasSaved ? html`<button type="button" class="btn btn--sm btn--ghost" onClick=${() => begin('edit')}>재배치</button>` : null}
          </div>`
        : null}
    </div>
    ${note ? html`<div class="lineup-card__note">${note}</div>` : null}

    ${mode === 'edit'
      ? html`<${LineupEditor} draftState=${draftState} roster=${roster} byNumber=${byNumber} />
          <div class="row row--wrap lineup-card__actions">
            <button type="button" class="btn btn--lg btn--primary" onClick=${finish} disabled=${!lineupCount(draftState.draft)}>
              <${Icon} name="lock" /> 배치완료
            </button>
            ${hasSaved ? html`<button type="button" class="btn btn--lg btn--ghost" onClick=${() => setMode('view')}>취소</button>` : null}
            ${lineupCount(draftState.draft) < SLOTS.length
              ? html`<span class="muted small">${SLOTS.length - lineupCount(draftState.draft)}자리가 비어 있어요. 비워 둔 채로도 저장할 수 있어요.</span>`
              : null}
          </div>`
      : mode === 'sub'
        ? html`<div class="lineup-editor">
            <${LineupCourt} lineup=${saved} byNumber=${byNumber} selectedSlot=${subOut} onSlot=${(i) => setSubOut(subOut === i ? null : i)} />
            <div class="lineup-editor__side">
              <p class="lineup-editor__step" role="status">
                <${Icon} name="target" size=${16} />
                ${subOut == null ? '① 나가는 선수(코트)를 눌러요.' : `② ${SLOTS[subOut].label} 자리에 들어갈 선수(벤치)를 눌러요.`}
              </p>
              <${Bench} roster=${roster} onCourt=${savedSet} selected=${null} onPick=${pickSubIn} label="들어갈 선수" />
              <button type="button" class="btn btn--ghost" onClick=${() => setMode('view')}>교체 취소</button>
            </div>
          </div>`
        : open && hasSaved
          ? html`<${LineupCourt} lineup=${saved} byNumber=${byNumber} compact />`
          : hasSaved
            ? html`<p class="lineup-card__summary small">
                ${normalizeLineup(saved).map((n, i) =>
                  n == null ? null : html`<span key=${i} class=${cx(i === SETTER_SLOT && 'is-setter')}>${SLOTS[i].label} <b class="num">${n}</b></span>`,
                )}
              </p>`
          : !hasSaved
            ? html`<p class="muted small">아직 배치가 없어요.${canEdit ? '' : ' 기록 담당이 배치하면 여기에 보여요.'}</p>`
            : null}
  </section>`;
}
