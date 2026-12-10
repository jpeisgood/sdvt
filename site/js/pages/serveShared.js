// 서브 화면들이 함께 쓰는 부품
import { html } from '../lib/html.js';
import { onLinkClick } from '../lib/router.js';
import { outSide } from '../lib/court.js';
import { isOnTarget, landZone } from '../data/stats.js';

/** 기록하기 / 통계 전환 (기록 권한이 있을 때만 보인다) */
export function ServeTabs({ current }) {
  return html`<nav class="segmented serve-tabs" aria-label="서브 메뉴">
    <a href="#/serve" aria-current=${current === 'record' ? 'page' : undefined} onClick=${onLinkClick}>기록하기</a>
    <a href="#/serve/stats" aria-current=${current === 'stats' ? 'page' : undefined} onClick=${onLinkClick}>통계</a>
  </nav>`;
}

/**
 * 서브 한 개의 결과 설명
 * kind: 'hit'(목적타 성공) | 'in'(인) | 'out'(아웃) | 'net'(네트)
 * mark: 색 말고도 구분할 수 있게 붙이는 한 글자
 */
export function describeServe(s) {
  if (s.result === 'net') return { kind: 'net', mark: '네', label: '네트' };
  if (s.result === 'out') {
    const side = outSide(s.land_x, s.land_y);
    return { kind: 'out', mark: '아', label: side ? `아웃 · ${side} 밖` : '아웃' };
  }
  const z = landZone(s);
  if (isOnTarget(s)) return { kind: 'hit', mark: '적', label: `목적타 성공 · ${z}번` };
  return { kind: 'in', mark: '인', label: `인 · ${z}번` };
}

export const RESULT_LEGEND = [
  { kind: 'hit', mark: '적', label: '목적타 성공' },
  { kind: 'in', mark: '인', label: '인 (목표 밖)' },
  { kind: 'out', mark: '아', label: '아웃' },
  { kind: 'net', mark: '네', label: '네트' },
];

export function ShotMark({ kind, mark, size }) {
  return html`<span class=${`shot-mark shot-mark--${kind}${size ? ` shot-mark--${size}` : ''}`} aria-hidden="true">${mark}</span>`;
}
