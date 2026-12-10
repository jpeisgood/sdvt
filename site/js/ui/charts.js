// 추이 그래프 (서브 성공률 / 목적타 성공률)
import { useRef, useState } from 'preact/hooks';
import { html } from '../lib/html.js';
import { useWidth } from './common.js';
import { fmtKoDate } from '../lib/dates.js';

const SERIES = [
  { key: 'inRate', label: '서브 성공률', color: 'var(--series-blue)' },
  { key: 'hitRate', label: '목적타 성공률', color: 'var(--team-orange)' },
];

export function TrendChart({ data, height = 230 }) {
  const boxRef = useRef(null);
  const width = useWidth(boxRef);
  const [hover, setHover] = useState(null);

  const m = { l: 40, r: 14, t: 14, b: 30 };
  const w = Math.max(0, width - m.l - m.r);
  const h = height - m.t - m.b;
  const n = data.length;
  const xAt = (i) => m.l + (n <= 1 ? w / 2 : (i / (n - 1)) * w);
  const yAt = (v) => m.t + h - v * h;

  const step = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(w / 70))));
  const ticks = data.map((d, i) => ({ i, d })).filter(({ i }) => i % step === 0 || i === n - 1);

  function onMove(e) {
    if (!n || !boxRef.current) return;
    const rect = boxRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const i = n <= 1 ? 0 : Math.round(((x - m.l) / w) * (n - 1));
    setHover(Math.max(0, Math.min(n - 1, i)));
  }

  const hv = hover != null ? data[hover] : null;

  return html`<div class="chart">
    <div class="legend chart__legend">
      ${SERIES.map((s) => html`<span><i style=${`background:${s.color}`}></i>${s.label}</span>`)}
    </div>
    <div class="chart__box" ref=${boxRef} onPointerMove=${onMove} onPointerLeave=${() => setHover(null)} onPointerDown=${onMove}>
      ${width > 0
        ? html`<svg width=${width} height=${height} role="img" aria-label="날짜별 서브 성공률과 목적타 성공률 그래프">
            ${[0, 0.25, 0.5, 0.75, 1].map(
              (v) => html`<g>
                <line x1=${m.l} x2=${m.l + w} y1=${yAt(v)} y2=${yAt(v)} stroke="var(--hairline-2)" stroke-dasharray=${v === 0 ? '' : '3 4'} />
                <text x=${m.l - 8} y=${yAt(v)} text-anchor="end" dominant-baseline="central" class="chart__axis">${v * 100}%</text>
              </g>`,
            )}
            ${ticks.map(
              ({ i, d }) => html`<text x=${xAt(i)} y=${height - 8} text-anchor="middle" class="chart__axis">${Number(d.date.slice(5, 7))}.${Number(d.date.slice(8, 10))}</text>`,
            )}
            ${hv
              ? html`<line x1=${xAt(hover)} x2=${xAt(hover)} y1=${m.t} y2=${m.t + h} stroke="var(--ink-4)" stroke-dasharray="2 3" />`
              : null}
            ${SERIES.map((s) => {
              const pts = data.map((d, i) => (d[s.key] == null ? null : [xAt(i), yAt(d[s.key])])).filter(Boolean);
              return html`<g>
                ${pts.length > 1
                  ? html`<polyline points=${pts.map((p) => p.join(',')).join(' ')} fill="none" stroke=${s.color} stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round" />`
                  : null}
                ${pts.map(
                  (p, k) => html`<circle cx=${p[0]} cy=${p[1]} r=${n > 24 ? 2.6 : 3.8} fill="#fff" stroke=${s.color} stroke-width="2.2" key=${k} />`,
                )}
              </g>`;
            })}
          </svg>`
        : null}
      ${hv
        ? html`<div
            class="chart__tip"
            style=${`left:${Math.min(Math.max(xAt(hover), 80), width - 80)}px`}
          >
            <b>${fmtKoDate(hv.date)}</b>
            <span>서브 ${hv.n}개</span>
            <span><i style="background:var(--series-blue)"></i>성공 ${hv.inRate == null ? '–' : `${Math.round(hv.inRate * 100)}%`}</span>
            <span><i style="background:var(--team-orange)"></i>목적타 ${hv.hitRate == null ? '–' : `${Math.round(hv.hitRate * 100)}%`}</span>
          </div>`
        : null}
    </div>
  </div>`;
}
