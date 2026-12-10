// 서브 기록용 코트: 큰 직사각형(코트 밖 = 아웃 영역) 안에 작은 직사각형(상대 코트)
// 실제 비율(미터)로 그리고, 어택라인·네트·9칸(도어락 배열)을 표시한다.
import { useRef } from 'preact/hooks';
import { html, cx } from '../lib/html.js';
import { COURT, SERVE_VIEW, zoneOf, zoneRect, svgPoint } from '../lib/court.js';

const ZONES = [1, 2, 3, 4, 5, 6, 7, 8, 9];

function heatColor(rate) {
  if (rate == null) return null;
  if (rate >= 0.5) return '#16A34A';
  if (rate >= 0.3) return '#F5B700';
  return '#E11D48';
}

/**
 * @param {{
 *   mode?: 'target'|'landing'|'view',
 *   target?: number|null,
 *   landing?: {x:number,y:number,result:string,onTarget?:boolean}|null,
 *   dots?: Array<{id:string,x:number,y:number,kind:'hit'|'in'|'out'}>,
 *   zoneStats?: Array<{zone:number,n:number,hit:number,hitRate:number|null}>,
 *   onZone?: (zone:number)=>void,
 *   onPoint?: (p:{x:number,y:number})=>void,
 *   label?: string,
 * }} props
 */
export function ServeCourt({ mode = 'view', target = null, landing = null, dots = [], zoneStats = null, onZone, onPoint, label }) {
  const svgRef = useRef(null);
  const v = SERVE_VIEW;
  const H = COURT.half;
  const ourBottom = v.minY + v.height;

  function handleClick(e) {
    const svg = svgRef.current;
    if (!svg) return;
    const p = svgPoint(svg, e.clientX, e.clientY);
    if (!p) return;
    if (mode === 'target') {
      const z = zoneOf(p.x, p.y);
      if (z) onZone?.(z);
    } else if (mode === 'landing') {
      if (p.y > H) return; // 네트를 넘지 못한 공은 '네트' 버튼으로 기록
      onPoint?.(p);
    }
  }

  function zoneKey(e, z) {
    if (mode !== 'target') return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onZone?.(z);
    }
  }

  const ringKind = landing ? (landing.result === 'out' ? 'out' : landing.onTarget ? 'hit' : 'in') : null;
  const heat = zoneStats ? new Map(zoneStats.map((z) => [z.zone, z])) : null;

  return html`<div
    class=${cx('court', mode === 'landing' && 'is-pickable', mode === 'target' && 'is-zone-pick')}
  >
    <svg
      ref=${svgRef}
      viewBox=${`${v.minX} ${v.minY} ${v.width} ${v.height}`}
      role="group"
      aria-label=${label || '상대 코트. 9칸 번호는 왼쪽 위가 1번, 오른쪽 아래가 9번'}
      onClick=${handleClick}
    >
      <!-- 코트 밖 (아웃 영역) -->
      <rect class="court__free" x=${v.minX} y=${v.minY} width=${v.width} height=${v.height} />
      <rect class="court__free-tex" x=${v.minX} y=${v.minY} width=${v.width} height=${v.height} />
      <text class="court__label court__label--muted" x=${H / 2} y=${-COURT.freeEnd / 2} font-size="0.62" text-anchor="middle" dominant-baseline="central" letter-spacing="0.25">OUT</text>
      <text class="court__label court__label--muted" x=${-COURT.freeSide / 2} y=${H / 2} font-size="0.62" text-anchor="middle" dominant-baseline="central" letter-spacing="0.25" transform=${`rotate(-90 ${-COURT.freeSide / 2} ${H / 2})`}>OUT</text>
      <text class="court__label court__label--muted" x=${H + COURT.freeSide / 2} y=${H / 2} font-size="0.62" text-anchor="middle" dominant-baseline="central" letter-spacing="0.25" transform=${`rotate(90 ${H + COURT.freeSide / 2} ${H / 2})`}>OUT</text>

      <!-- 상대 코트 바닥 -->
      <rect class="court__floor" x="0" y="0" width=${H} height=${H} />
      <!-- 우리 코트 (네트 아래 일부) -->
      <rect class="court__floor-ours" x="0" y=${H} width=${H} height=${ourBottom - H} />

      <!-- 통계: 구역 색칠 -->
      ${heat
        ? ZONES.map((z) => {
            const r = zoneRect(z);
            const s = heat.get(z);
            const color = heatColor(s?.hitRate ?? null);
            return color
              ? html`<rect class="zone__heat" x=${r.x} y=${r.y} width=${r.w} height=${r.h} fill=${color} fill-opacity=${0.38 + Math.min(0.32, (s.n || 0) / 60)} />`
              : null;
          })
        : null}

      <!-- 9칸 구분 점선 -->
      <line class="court__zone-line" x1="3" y1="0" x2="3" y2=${H} />
      <line class="court__zone-line" x1="6" y1="0" x2="6" y2=${H} />
      <line class="court__zone-line" x1="0" y1="3" x2=${H} y2="3" />

      <!-- 라인 -->
      <rect class="court__line" x="0" y="0" width=${H} height=${H} />
      <line class="court__line court__line--attack" x1="0" y1=${H - COURT.attack} x2=${H} y2=${H - COURT.attack} />
      <line class="court__line" x1="0" y1=${H} x2="0" y2=${ourBottom} />
      <line class="court__line" x1=${H} y1=${H} x2=${H} y2=${ourBottom} />

      <!-- 라벨 -->
      <text class="court__label" x=${H + 0.25} y=${H - COURT.attack} font-size="0.42" dominant-baseline="central">어택라인</text>
      <text class="court__label court__label--muted" x=${H + 0.25} y=${-0.02} font-size="0.42" dominant-baseline="central">엔드라인</text>
      <text class="court__label" x=${H / 2} y=${H + (ourBottom - H) / 2 + 0.15} font-size="0.5" text-anchor="middle" dominant-baseline="central">우리 코트 · 서버는 이쪽</text>

      <!-- 9칸 -->
      ${ZONES.map((z) => {
        const r = zoneRect(z);
        const s = heat?.get(z);
        const isTarget = target === z;
        return html`<g
          class=${cx('zone', isTarget && 'is-target')}
          role=${mode === 'target' ? 'button' : undefined}
          tabindex=${mode === 'target' ? 0 : undefined}
          aria-label=${mode === 'target' ? `${z}번 구역` : undefined}
          aria-pressed=${mode === 'target' ? String(isTarget) : undefined}
          onKeyDown=${(e) => zoneKey(e, z)}
        >
          <rect class="zone__hit" x=${r.x} y=${r.y} width=${r.w} height=${r.h} />
          ${heat
            ? html`
                <text class="zone__num" x=${r.x + 0.38} y=${r.y + 0.42} font-size="0.5" text-anchor="start">${z}</text>
                <text class="zone__stat" x=${r.x + 1.5} y=${r.y + 1.3} font-size="0.85">${s?.n ? `${Math.round((s.hit / s.n) * 100)}%` : '–'}</text>
                <text class="zone__stat zone__stat--sub" x=${r.x + 1.5} y=${r.y + 2.15} font-size="0.42">${s?.n ? `${s.hit}/${s.n}` : '기록 없음'}</text>
              `
            : html`<text class="zone__num" x=${r.x + 1.5} y=${r.y + 1.55} font-size=${mode === 'target' || isTarget ? 1.55 : 1.1}>${z}</text>`}
        </g>`;
      })}
      ${target
        ? (() => {
            const r = zoneRect(target);
            return html`<g>
              <rect class="zone__target-under" x=${r.x + 0.06} y=${r.y + 0.06} width=${r.w - 0.12} height=${r.h - 0.12} rx="0.12" />
              <rect class="zone__target-ring" x=${r.x + 0.06} y=${r.y + 0.06} width=${r.w - 0.12} height=${r.h - 0.12} rx="0.12" />
            </g>`;
          })()
        : null}

      <!-- 네트 -->
      <rect class="court__net" x="-0.95" y=${H - 0.11} width=${H + 1.9} height="0.22" />
      <rect class="court__net-tape" x="-0.95" y=${H - 0.11} width=${H + 1.9} height="0.06" />
      <rect class="court__antenna" x="-0.07" y=${H - 0.2} width="0.14" height="0.4" />
      <rect class="court__antenna" x=${H - 0.07} y=${H - 0.2} width="0.14" height="0.4" />
      <circle class="court__post" cx="-0.95" cy=${H} r="0.2" />
      <circle class="court__post" cx=${H + 0.95} cy=${H} r="0.2" />
      <text class="court__label" x=${H + 1.3} y=${H} font-size="0.42" dominant-baseline="central">네트</text>

      <!-- 통계: 떨어진 위치 점 -->
      ${dots.map(
        (d) => html`<circle key=${d.id} class=${`dot dot--${d.kind}`} cx=${d.x} cy=${d.y} r="0.2" />`,
      )}

      <!-- 방금 찍은 공 -->
      ${landing && landing.x != null
        ? html`<g key=${`${landing.x},${landing.y}`} class="ball ball--new">
            <ellipse cx=${landing.x + 0.08} cy=${landing.y + 0.34} rx="0.42" ry="0.14" fill="#071433" opacity="0.28" />
            <circle class=${`ball__ring ball__ring--${ringKind}`} cx=${landing.x} cy=${landing.y} r="0.62" />
            <use href="#volleyball" x=${landing.x - 0.38} y=${landing.y - 0.38} width="0.76" height="0.76" />
          </g>`
        : null}
    </svg>
  </div>`;
}
