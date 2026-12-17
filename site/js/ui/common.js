// 공통 화면 부품
import { render } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { html, cx } from '../lib/html.js';
import { Icon } from './icons.js';
import { useStore, dismissToast, retryFailedSaves } from '../data/store.js';
import { PERIODS, periodRange, shiftAnchor } from '../data/stats.js';
import { fmtKoDate, fmtMonth, fmtWeek, monthOf, todayKST, weekStart } from '../lib/dates.js';

/** 화면 제목 */
export function PageHead({ kicker, title, desc, actions, i = 0 }) {
  return html`<header class="page-head">
    <div class="page-head__text">
      ${kicker ? html`<span class="kicker reveal" style=${`--i:${i}`}>${kicker}</span>` : null}
      <h1 class="page-head__title reveal" style=${`--i:${i + 1}`}>${title}</h1>
      ${desc ? html`<p class="page-head__desc reveal" style=${`--i:${i + 2}`}>${desc}</p>` : null}
    </div>
    ${actions ? html`<div class="page-head__actions reveal" style=${`--i:${i + 2}`}>${actions}</div>` : null}
  </header>`;
}

/** 숫자 타일 */
export function Tile({ label, value, unit, sub, accent, dark, icon }) {
  return html`<div class=${cx('tile', dark && 'tile--dark')} style=${accent ? `--tile-accent:${accent}` : ''}>
    <div class="tile__label">${icon ? html`<${Icon} name=${icon} size=${16} />` : null}${label}</div>
    <div class="tile__value">${value}${unit ? html`<span class="tile__unit">${unit}</span>` : null}</div>
    ${sub ? html`<div class="tile__sub">${sub}</div>` : null}
  </div>`;
}

/** 비율 숫자 → 타일 값/단위 */
export function rateParts(rate) {
  if (rate == null) return { value: '–', unit: '' };
  return { value: String(Math.round(rate * 100)), unit: '%' };
}

export function Segmented({ options, value, onChange, dark, label }) {
  return html`<div class=${cx('segmented', dark && 'segmented--dark')} role="group" aria-label=${label}>
    ${options.map(
      (o) => html`<button type="button" aria-pressed=${String(o.id === value)} onClick=${() => onChange(o.id)}>${o.label}</button>`,
    )}
  </div>`;
}

/** 기간 선택 줄: 날짜별 / 주간 / 월별 / 누적 + 앞뒤 이동 */
export function PeriodBar({ period, anchor, onChange, extra }) {
  const today = todayKST();
  const { to } = periodRange(period, anchor);
  const label =
    period === 'day'
      ? fmtKoDate(anchor, { year: anchor.slice(0, 4) !== today.slice(0, 4) })
      : period === 'week'
        ? `${fmtWeek(weekStart(anchor))}`
        : period === 'month'
          ? fmtMonth(monthOf(anchor))
          : '처음부터 지금까지';
  const canNext = period !== 'all' && to < today;
  return html`<div class="period">
    <${Segmented}
      label="기간"
      options=${PERIODS}
      value=${period}
      onChange=${(p) => onChange({ period: p, anchor })}
    />
    <div class="row">
      ${extra}
      ${period === 'all'
        ? html`<span class="chip chip--line"><${Icon} name="calendar" />${label}</span>`
        : html`<div class="stepper">
            <button type="button" aria-label="이전" onClick=${() => onChange({ period, anchor: shiftAnchor(period, anchor, -1) })}>
              <${Icon} name="left" />
            </button>
            <span class="stepper__label tabular">${label}</span>
            <button type="button" aria-label="다음" disabled=${!canNext} onClick=${() => onChange({ period, anchor: shiftAnchor(period, anchor, 1) })}>
              <${Icon} name="right" />
            </button>
          </div>`}
    </div>
  </div>`;
}

export function Empty({ icon = 'ball', title, text, children }) {
  return html`<div class="empty">
    <${Icon} name=${icon} stroke=${1.4} />
    ${title ? html`<p class="empty__title">${title}</p>` : null}
    ${text ? html`<p class="empty__text">${text}</p>` : null}
    ${children}
  </div>`;
}

/** 아래(휴대폰) 또는 오른쪽(PC)에서 열리는 시트 */
/**
 * body 바로 아래에 그리기. 페이지 층이 transform으로 움직여도 position:fixed 창이 화면 기준으로 뜨게.
 */
export function Portal({ children }) {
  const host = useRef(null);
  if (!host.current) host.current = document.createElement('div');
  useEffect(() => {
    const el = host.current;
    document.body.appendChild(el);
    return () => {
      render(null, el);
      el.remove();
    };
  }, []);
  useEffect(() => {
    render(children, host.current);
  });
  return null;
}

export function Sheet({ title, onClose, children, footer, labelledBy, wide }) {
  const ref = useRef(null);
  useEffect(() => {
    const prev = document.activeElement;
    // 페이지 층이 transform으로 움직이므로 focus가 뒤 화면을 스크롤하지 않게 막는다
    ref.current?.focus({ preventScroll: true });
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      prev?.focus?.({ preventScroll: true });
    };
  }, []);
  return html`<div class="sheet-root">
    <div class="sheet-backdrop" onClick=${onClose}></div>
    <section class=${cx('sheet', wide && 'sheet--wide')} role="dialog" aria-modal="true" aria-label=${labelledBy ? undefined : title} tabindex="-1" ref=${ref}>
      <div class="sheet__grab"></div>
      <div class="sheet__head">
        <h2 class="sheet__title">${title}</h2>
        <button type="button" class="btn btn--ghost btn--icon" aria-label="닫기" onClick=${onClose}><${Icon} name="close" /></button>
      </div>
      <div class="sheet__body">${children}</div>
      ${footer ? html`<div class="sheet__foot">${footer}</div>` : null}
    </section>
  </div>`;
}

/** 화면 아래 알림 */
export function Toasts() {
  const toasts = useStore((s) => s.toasts);
  return html`<div class="toasts" role="status" aria-live="polite">
    ${toasts.map(
      (t) => html`<div key=${t.id} class=${cx('toast', `toast--${t.kind}`)}>
        <${Icon} name=${t.kind === 'error' ? 'alert' : t.kind === 'warn' ? 'alert' : 'check'} />
        <span class="toast__text">${t.text}</span>
        ${t.action
          ? html`<button type="button" class="toast__action" onClick=${() => { t.action.run(); dismissToast(t.id); }}>${t.action.label}</button>`
          : null}
      </div>`,
    )}
  </div>`;
}

/** 저장 상태 표시 */
export function SyncStatus({ compact }) {
  const { mode, sync, online } = useStore((s) => ({ mode: s.mode, sync: s.sync, online: s.online }));
  let cls = 'is-ok';
  let text = '모든 기록 저장됨';
  if (mode === 'demo') {
    cls = 'is-demo';
    text = '샘플 모드 · 저장 안 됨';
  } else if (!online) {
    cls = 'is-offline';
    text = sync.pending ? `인터넷 끊김 · 대기 ${sync.pending}건` : '인터넷 끊김';
  } else if (sync.failed) {
    cls = 'is-failed';
    text = `저장 실패 ${sync.failed}건 · 다시 시도`;
  } else if (sync.pending) {
    cls = 'is-pending';
    text = `저장 중 ${sync.pending}건`;
  }
  const clickable = mode === 'live' && sync.failed > 0;
  if (compact) {
    return html`<button type="button" class=${cx('topbar__sync', 'sync', cls)} aria-label=${text} title=${text} onClick=${clickable ? retryFailedSaves : undefined}>
      <span class="sync__dot"></span>
    </button>`;
  }
  return html`<button type="button" class=${cx('sync', cls)} onClick=${clickable ? retryFailedSaves : undefined} aria-live="polite">
    <span class="sync__dot"></span>
    <span class="sync__text">${text}</span>
  </button>`;
}

/** 저장 상태 작은 아이콘 (기록 한 줄) */
export function RowSync({ state }) {
  if (state === 'saved') return html`<span class="row-sync row-sync--saved" title="저장됨"><${Icon} name="check" size=${14} stroke=${2.4} /></span>`;
  if (state === 'failed') return html`<span class="row-sync row-sync--failed" title="저장 실패"><${Icon} name="alert" size=${14} stroke=${2.2} /></span>`;
  return html`<span class="row-sync row-sync--pending" title="저장 중"><${Icon} name="refresh" size=${14} stroke=${2.2} class="spin" /></span>`;
}

/** 크기를 재는 훅 (그래프용) */
export function useWidth(ref) {
  const [w, setW] = useState(0);
  useEffect(() => {
    if (!ref.current) return undefined;
    const ro = new ResizeObserver((entries) => setW(Math.round(entries[0].contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return w;
}
