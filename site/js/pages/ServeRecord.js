// 서브 기록 (B 등급 화면: 빠르고 정확한 입력, 장식 애니메이션 없음)
// 흐름: ① 선수 → ② 목표 구역 → 확인 → ③ 공이 떨어진 곳 → 기록 저장
// 선수마다 5~10번 반복한다. 서브 기회는 한 번에 1번씩 기록한다.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { html, cx } from '../lib/html.js';
import { Icon } from '../ui/icons.js';
import { Jersey, JerseyChip } from '../ui/Jersey.js';
import { ServeCourt } from '../ui/Court.js';
import { Empty, RowSync, Segmented } from '../ui/common.js';
import { ServeTabs, describeServe, ShotMark, RESULT_LEGEND } from './serveShared.js';
import { useStore, recordServe, undoLastServe, softDeleteServe, restoreServe, toast } from '../data/store.js';
import { judgeLanding } from '../lib/court.js';
import { summarize, isOnTarget } from '../data/stats.js';
import { fmtKoDate, fmtTime, todayKST } from '../lib/dates.js';
import { onLinkClick } from '../lib/router.js';
import { pct } from '../lib/util.js';

const PREF_KEY = 'sdvt.pref.serve.v1';
const GOALS = [5, 10, 20];
const STEPS = [
  { id: 'player', n: 1, label: '선수' },
  { id: 'target', n: 2, label: '목표 구역' },
  { id: 'landing', n: 3, label: '낙하지점' },
];

// 화면 설정(고른 선수, 목표 개수)만 이 기기에 기억한다. 기록은 여기에 두지 않는다.
function readPrefs() {
  try {
    const p = JSON.parse(localStorage.getItem(PREF_KEY) || '{}');
    return p && typeof p === 'object' ? p : {};
  } catch {
    return {};
  }
}
function writePrefs(p) {
  try {
    localStorage.setItem(PREF_KEY, JSON.stringify(p));
  } catch {
    // 저장 공간이 없으면 설정만 기억하지 못할 뿐이다
  }
}

/** 아직 저장하지 않은 낙하지점으로 판정 미리 보기 */
function draftOf(landing, target) {
  if (!landing) return null;
  if (landing === 'net') return { result: 'net', land_x: null, land_y: null, target_zone: target };
  const j = judgeLanding(landing.x, landing.y, target);
  return { result: j.result, land_x: landing.x, land_y: landing.y, target_zone: target };
}

function statusText({ player, step, target, draft }) {
  if (!player) return { text: '먼저 위에서 기록할 선수를 골라 주세요.' };
  if (step === 'target') {
    return target
      ? { text: `목표 ${target}번 구역. 맞으면 확인을 눌러 주세요.` }
      : { text: '노릴 구역을 눌러 주세요. 도어락처럼 왼쪽 위가 1번이에요.' };
  }
  if (!draft) return { text: '공이 떨어진 곳을 눌러 주세요. 네트에 걸렸으면 네트를 눌러요.' };
  const d = describeServe(draft);
  const extra = d.kind === 'in' ? ` (목표 ${target}번)` : '';
  return { text: `${d.label}${extra}`, kind: d.kind, mark: d.mark };
}

function ShotRow({ s, n, canEdit }) {
  const d = describeServe(s);
  const deleted = Boolean(s.deleted_at);
  return html`<li class=${cx('shot-row', deleted && 'is-deleted')}>
    <span class="shot-row__n num">${deleted ? '–' : n}</span>
    <${ShotMark} kind=${d.kind} mark=${d.mark} />
    <span class="shot-row__main">
      <b>${deleted ? '지운 기록' : d.label}</b>
      <span class="shot-row__meta">목표 ${s.target_zone ?? '–'}번 · ${fmtTime(s.occurred_at)}</span>
    </span>
    ${deleted ? null : html`<${RowSync} state=${s._sync} />`}
    ${canEdit
      ? deleted
        ? html`<button type="button" class="btn btn--sm btn--ghost" onClick=${() => restoreServe(s.id)}>되살리기</button>`
        : html`<button
            type="button"
            class="btn btn--sm btn--ghost btn--icon shot-row__del"
            aria-label=${`${n}번째 서브 기록 지우기`}
            title="지우기"
            onClick=${() => {
              softDeleteServe(s.id);
              toast('기록을 지웠어요.', { action: { label: '되살리기', run: () => restoreServe(s.id) }, ttl: 5000 });
            }}
          ><${Icon} name="x" size=${18} /></button>`
      : null}
  </li>`;
}

export function ServeRecordPage() {
  const { players, serves, attendance } = useStore((s) => ({ players: s.players, serves: s.serves, attendance: s.attendance }));
  const today = todayKST();
  const prefs = useMemo(readPrefs, []);
  const active = useMemo(() => players.filter((p) => !p.deleted_at), [players]);

  const [playerId, setPlayerId] = useState(() => (active.some((p) => p.id === prefs.playerId) ? prefs.playerId : null));
  const [target, setTarget] = useState(() => (prefs.target >= 1 && prefs.target <= 9 ? prefs.target : null));
  const [step, setStep] = useState(() => (playerId ? 'target' : 'player'));
  const [landing, setLanding] = useState(null);
  const [goal, setGoal] = useState(GOALS.includes(prefs.goal) ? prefs.goal : 10);
  const [keepTarget, setKeepTarget] = useState(Boolean(prefs.keepTarget));
  const [last, setLast] = useState(null);
  const stripRef = useRef(null);

  useEffect(() => writePrefs({ playerId, target, goal, keepTarget }), [playerId, target, goal, keepTarget]);

  const player = active.find((p) => p.id === playerId) || null;

  // 오늘 출석 (체크했다면 출석한 선수를 앞에, 결석한 선수는 흐리게)
  const todayAtt = attendance.filter((a) => a.practice_date === today);
  const checkedToday = todayAtt.length > 0;
  const presentToday = new Set(todayAtt.filter((a) => a.present).map((a) => a.player_id));
  const ordered = checkedToday
    ? [...active.filter((p) => presentToday.has(p.id)), ...active.filter((p) => !presentToday.has(p.id))]
    : active;

  const todayAll = useMemo(() => serves.filter((s) => s.practice_date === today), [serves, today]);
  const countBy = useMemo(() => {
    const m = new Map();
    for (const s of todayAll) if (!s.deleted_at) m.set(s.player_id, (m.get(s.player_id) || 0) + 1);
    return m;
  }, [todayAll]);
  const mineAll = todayAll.filter((s) => s.player_id === playerId);
  const mine = mineAll.filter((s) => !s.deleted_at);
  const sum = summarize(mine);
  const canUndo = serves.some((s) => s._mine && !s.deleted_at);

  const draft = draftOf(landing, target);
  const status = statusText({ player, step, target, draft });
  const done = player && mine.length >= goal;

  const nextPlayer = (() => {
    if (!player) return null;
    const idx = ordered.findIndex((p) => p.id === player.id);
    for (let k = 1; k < ordered.length; k += 1) {
      const p = ordered[(idx + k) % ordered.length];
      const absent = checkedToday && !presentToday.has(p.id);
      if (!absent && (countBy.get(p.id) || 0) < goal) return p;
    }
    return null;
  })();

  function choosePlayer(id) {
    setPlayerId(id);
    setLanding(null);
    setLast(null);
    setStep(keepTarget && target ? 'landing' : 'target');
  }

  function goStep(id) {
    if (id === 'player') {
      stripRef.current?.querySelector('[aria-pressed="true"], button')?.focus();
      return;
    }
    if (!player) return;
    if (id === 'landing' && !target) return;
    setStep(id);
  }

  function confirmTarget() {
    if (!player || !target) return;
    setStep('landing');
  }

  function save() {
    if (!player || !target || !draft) return;
    const row = recordServe({ playerId: player.id, targetZone: target, result: draft.result, x: draft.land_x, y: draft.land_y });
    if (!row) return;
    navigator.vibrate?.(12);
    setLast({ ...describeServe(draft), n: mine.length + 1, name: player.name });
    setLanding(null);
    setStep(keepTarget ? 'landing' : 'target');
  }

  function undo() {
    const r = undoLastServe();
    if (!r) return;
    const p = active.find((x) => x.id === r.player_id);
    setLast(null);
    setLanding(null);
    toast(`${p ? `${p.name} ` : ''}마지막 서브 기록을 지웠어요.`, {
      ttl: 5000,
      action: { label: '되살리기', run: () => restoreServe(r.id) },
    });
  }

  // 키보드 (PC에서 기록할 때): 1~9 목표, Enter 확인/저장, N 네트, Ctrl/⌘+Z 되돌리기
  const keys = useRef({});
  keys.current = { step, player, target, landing, confirmTarget, save, undo, setTarget, setLanding };
  useEffect(() => {
    function onKey(e) {
      const k = keys.current;
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      if (document.querySelector('.sheet-root')) return;
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        k.undo();
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey || !k.player) return;
      if (k.step === 'target' && /^[1-9]$/.test(e.key)) {
        k.setTarget(Number(e.key));
        return;
      }
      if (k.step === 'landing' && (e.key === 'n' || e.key === 'N' || e.key === 'ㅜ')) {
        k.setLanding('net');
        return;
      }
      if (e.key === 'Enter' && !(t instanceof Element && t.closest('button, a, [role="button"]'))) {
        e.preventDefault();
        if (k.step === 'target') k.confirmTarget();
        else if (k.step === 'landing') k.save();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!active.length) {
    return html`<div class="wrap serve-rec">
      <div class="serve-head">
        <div class="serve-head__text"><p class="kicker">SERVE LAB</p><h1 class="serve-head__title">서브 기록</h1></div>
        <${ServeTabs} current="record" />
      </div>
      <div class="card">
        <${Empty} icon="locker" title="락커룸에 선수가 없어요" text="감독님이 락커룸에서 선수를 먼저 등록하면 기록을 시작할 수 있어요.">
          <a class="btn btn--primary" href="#/locker" onClick=${onLinkClick}>락커룸으로 가기</a>
        </${Empty}>
      </div>
    </div>`;
  }

  const stepIndex = player ? STEPS.findIndex((s) => s.id === step) : 0;
  const landingMarker =
    draft && draft.result !== 'net' ? { x: draft.land_x, y: draft.land_y, result: draft.result, onTarget: isOnTarget(draft) } : null;
  const todayDots = mine
    .filter((s) => s.result !== 'net')
    .map((s) => ({ id: s.id, x: s.land_x, y: s.land_y, kind: describeServe(s).kind }));

  return html`<div class="wrap serve-rec">
    <div class="serve-head">
      <div class="serve-head__text">
        <p class="kicker">SERVE LAB · ${fmtKoDate(today)}</p>
        <h1 class="serve-head__title">서브 기록</h1>
      </div>
      <${ServeTabs} current="record" />
    </div>

    <section class=${cx('card serve-players', !player && 'is-attention')} aria-labelledby="pick-title">
      <div class="serve-players__head">
        <h2 id="pick-title" class="serve-players__title"><span class="step-no num">1</span>선수 선택</h2>
        <span class="muted small">
          ${checkedToday ? `출석 ${presentToday.size}명 먼저` : '오늘 출석 체크 전'} · 숫자는 오늘 서브 개수
        </span>
      </div>
      <div class="serve-players__list" ref=${stripRef} role="group" aria-label="선수">
        ${ordered.map(
          (p) => html`<${JerseyChip}
            key=${p.id}
            player=${p}
            size=${44}
            selected=${p.id === playerId}
            dim=${checkedToday && !presentToday.has(p.id)}
            tag=${countBy.get(p.id) || null}
            onClick=${() => choosePlayer(p.id)}
          />`,
        )}
      </div>
    </section>

    <div class="serve-grid">
      <div class="serve-main">
        <section class="card serve-court-card" aria-label="서브 코트">
          <ol class="steps" aria-label="기록 단계">
            ${STEPS.map((s, i) => {
              const state = i < stepIndex ? 'done' : i === stepIndex ? 'now' : 'todo';
              const label =
                s.id === 'player' && player ? player.name : s.id === 'target' && target && i < stepIndex ? `목표 ${target}번` : s.label;
              return html`<li class=${cx('steps__item', `is-${state}`)}>
                <button type="button" onClick=${() => goStep(s.id)} aria-current=${state === 'now' ? 'step' : undefined}>
                  <span class="steps__n num">${state === 'done' ? html`<${Icon} name="check" size=${14} stroke=${3} />` : s.n}</span>
                  <span class="steps__label">${label}</span>
                </button>
              </li>`;
            })}
          </ol>

          <div class=${cx('serve-status', status.kind && `serve-status--${status.kind}`)} role="status" aria-live="polite">
            ${status.mark ? html`<${ShotMark} kind=${status.kind} mark=${status.mark} />` : html`<${Icon} name=${step === 'landing' ? 'ball' : 'target'} size=${20} />`}
            <span>${status.text}</span>
          </div>

          <div class=${cx('serve-court', !player && 'is-locked')}>
            <${ServeCourt}
              mode=${!player ? 'view' : step === 'target' ? 'target' : 'landing'}
              target=${player ? target : null}
              landing=${landingMarker}
              dots=${step === 'landing' ? todayDots : []}
              onZone=${(z) => setTarget(z)}
              onPoint=${(p) => setLanding(p)}
              label=${step === 'landing' ? '상대 코트. 공이 떨어진 곳을 누르세요' : '상대 코트. 노릴 구역을 고르세요. 왼쪽 위가 1번'}
            />
            ${!player ? html`<div class="serve-court__lock"><${Icon} name="people" size=${26} /><span>선수를 먼저 골라 주세요</span></div>` : null}
          </div>

          <label class="switch serve-keep">
            <input type="checkbox" checked=${keepTarget} onChange=${(e) => setKeepTarget(e.currentTarget.checked)} />
            <span class="switch__track" aria-hidden="true"></span>
            <span>같은 목표로 계속 기록하기 <span class="muted">(목표 확인 단계를 건너뛰어요)</span></span>
          </label>
        </section>

        <div class="action-bar" role="group" aria-label="기록 버튼">
          <button type="button" class="btn btn--lg action-bar__undo" onClick=${undo} disabled=${!canUndo} title="이 기기에서 마지막으로 기록한 서브를 지워요 (Ctrl+Z)">
            <${Icon} name="undo" /> <span>되돌리기</span>
          </button>
          ${step === 'landing' && player
            ? html`<button
                  type="button"
                  class=${cx('btn btn--lg action-bar__net', landing === 'net' && 'is-selected')}
                  aria-pressed=${String(landing === 'net')}
                  onClick=${() => setLanding(landing === 'net' ? null : 'net')}
                >
                  <${Icon} name="net" /> 네트
                </button>
                <button type="button" class="btn btn--lg btn--primary action-bar__go" onClick=${save} disabled=${!draft}>
                  <${Icon} name="check" /> 기록 저장
                </button>`
            : html`<button type="button" class="btn btn--lg btn--primary action-bar__go" onClick=${confirmTarget} disabled=${!player || !target}>
                ${player && target ? html`<${Icon} name="check" /> 목표 ${target}번 확인` : player ? '목표 구역을 골라 주세요' : '선수를 골라 주세요'}
              </button>`}
        </div>
      </div>

      <aside class="serve-side">
        ${player
          ? html`<section class="card card--pad serve-me" aria-labelledby="me-title">
              <div class="serve-me__head">
                <${Jersey} number=${player.number} name=${player.name} size=${54} selected />
                <div class="serve-me__id">
                  <p class="kicker">NO. ${player.number ?? '–'} · ${player.position_main || '포지션 미정'}</p>
                  <h2 class="serve-me__name" id="me-title">${player.name}</h2>
                  <p class="muted small">오늘 ${mine.length}개 / 목표 ${goal}개</p>
                </div>
              </div>
              <div class="serve-me__goal">
                <span class="small muted">목표 개수</span>
                <${Segmented}
                  label="선수 한 명당 목표 서브 개수"
                  options=${GOALS.map((g) => ({ id: g, label: `${g}개` }))}
                  value=${goal}
                  onChange=${setGoal}
                />
              </div>
              <ol class="shot-dots" aria-label=${`오늘 서브 ${mine.length}개`}>
                ${Array.from({ length: Math.max(goal, mine.length) }, (_, i) => {
                  const s = mine[i];
                  if (!s) return html`<li class="shot-dots__empty" key=${`e${i}`}><span class="num">${i + 1}</span></li>`;
                  const d = describeServe(s);
                  return html`<li key=${s.id} title=${`${i + 1}번째: ${d.label}`}><${ShotMark} kind=${d.kind} mark=${d.mark} /></li>`;
                })}
              </ol>
              <div class="mini-stats">
                <div><span>서브 성공</span><b class="num">${pct(sum.inCount, sum.n)}</b><small>${sum.inCount}/${sum.n}</small></div>
                <div><span>목적타 성공</span><b class="num">${pct(sum.hit, sum.n)}</b><small>${sum.hit}/${sum.n}</small></div>
                <div><span>아웃 · 네트</span><b class="num">${sum.out + sum.net}</b><small>아웃 ${sum.out} · 네트 ${sum.net}</small></div>
              </div>
              ${done
                ? html`<div class="serve-me__done">
                    <${Icon} name="sparkle" size=${22} />
                    <span><b>목표 ${goal}개 완료!</b>${nextPlayer ? ' 다음 선수로 넘어갈까요?' : ' 모두 목표를 채웠어요.'}</span>
                    ${nextPlayer
                      ? html`<button type="button" class="btn btn--accent" onClick=${() => choosePlayer(nextPlayer.id)}>
                          ${nextPlayer.name} <${Icon} name="right" size=${18} />
                        </button>`
                      : null}
                  </div>`
                : null}
              ${last
                ? html`<p class="serve-me__last"><${ShotMark} kind=${last.kind} mark=${last.mark} size="sm" /> 방금 ${last.n}번째: ${last.label}</p>`
                : null}
            </section>

            <section class="card card--pad" aria-labelledby="list-title">
              <div class="card__head">
                <h2 class="card__title" id="list-title">오늘 기록</h2>
                <span class="muted small">지운 기록은 되살릴 수 있어요</span>
              </div>
              ${mineAll.length
                ? html`<ol class="shot-list">
                    ${(() => {
                      let n = 0;
                      const numbered = mineAll.map((s) => ({ s, n: s.deleted_at ? null : (n += 1) }));
                      return numbered.reverse().map(({ s, n: k }) => html`<${ShotRow} key=${s.id} s=${s} n=${k} canEdit=${true} />`);
                    })()}
                  </ol>`
                : html`<p class="muted small">아직 오늘 기록이 없어요. 코트에서 첫 서브를 기록해 보세요.</p>`}
              <div class="legend shot-legend">
                ${RESULT_LEGEND.map((r) => html`<span key=${r.kind}><${ShotMark} kind=${r.kind} mark=${r.mark} size="sm" />${r.label}</span>`)}
              </div>
            </section>`
          : html`<section class="card card--pad serve-help">
              <h2 class="card__title"><${Icon} name="ball" /> 기록하는 순서</h2>
              <ol class="howto">
                <li><b>선수</b>를 고르고</li>
                <li>노릴 <b>목표 구역</b>을 누른 뒤 확인</li>
                <li>공이 <b>실제로 떨어진 곳</b>을 누르고 기록 저장</li>
              </ol>
              <p class="muted small">라인 위에 떨어진 공은 인이에요. 코트 밖은 아웃, 넘어가지 못한 공은 네트로 기록해요. 서브 성공률과 목적타 성공률은 모두 전체 서브 수로 나눠요.</p>
              <p class="muted small">PC에서는 키보드로도 기록할 수 있어요: 1~9 목표, Enter 확인·저장, N 네트, Ctrl+Z 되돌리기.</p>
            </section>`}
      </aside>
    </div>
  </div>`;
}
