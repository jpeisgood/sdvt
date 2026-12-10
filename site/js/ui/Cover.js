// 시네마틱 표지: 홈·락커룸 첫 화면을 영화 장면처럼 보여 주는 공통 부품
// (모양은 css/scenes.css)
import { html } from '../lib/html.js';
import { CONFIG } from '../config.js';

/** 표지 아래 본문으로 부드럽게 내려간다 */
export function enterSection(id) {
  const el = document.getElementById(id);
  if (!el) return;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  el.focus({ preventScroll: true });
}

/** 표지 맨 위 줄: SDVT ─── SEONGDEOK VOLLEYBALL TEAM */
export function CoverBar() {
  return html`<div class="cover-bar">
    <span class="cover-bar__brand">SDVT</span>
    <span class="cover-bar__team">${CONFIG.TEAM_NAME_EN}</span>
  </div>`;
}

/** 표지 왼쪽 아래 제목: OUR HOME COURT / 홈 / 다시 모여, 함께 뛰는 곳. */
export function CoverCaption({ kicker, title, sub }) {
  return html`<div class="cover-cap">
    <p class="cover-cap__kicker">${kicker}</p>
    <h1 class="cover-cap__title">${title}</h1>
    ${sub ? html`<p class="cover-cap__sub">${sub}</p>` : null}
  </div>`;
}

/** 바로 입장 → (표지 아래 본문으로) */
export function EnterButton({ target, label = '바로 입장' }) {
  return html`<button type="button" class="cta" onClick=${() => enterSection(target)}>
    <span>${label}</span><span class="cta__arrow" aria-hidden="true">→</span>
  </button>`;
}

/** 3D로 기울어진 코트 (홈 표지) */
export function Court3D() {
  return html`<div class="court3d" aria-hidden="true">
    <div class="court3d__plane">
      <svg class="court3d__svg" viewBox="0 0 2200 1300" preserveAspectRatio="none">
        <defs>
          <linearGradient id="c3dFree" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stop-color="#3A3F49" />
            <stop offset="1" stop-color="#23272F" />
          </linearGradient>
          <linearGradient id="c3dFloor" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stop-color="#4A4E57" />
            <stop offset="0.55" stop-color="#3A3D45" />
            <stop offset="1" stop-color="#2D3037" />
          </linearGradient>
          <radialGradient id="c3dShine" cx="0.62" cy="0.35" r="0.6">
            <stop offset="0" stop-color="#FFFFFF" stop-opacity="0.12" />
            <stop offset="1" stop-color="#FFFFFF" stop-opacity="0" />
          </radialGradient>
        </defs>
        <rect width="2200" height="1300" fill="url(#c3dFree)" />
        <rect x="200" y="200" width="1800" height="900" fill="url(#c3dFloor)" />
        <rect width="2200" height="1300" fill="url(#c3dShine)" />
        <g fill="none" stroke="#DCCDB2" stroke-opacity="0.85" stroke-width="9">
          <rect x="200" y="200" width="1800" height="900" />
          <line x1="800" y1="200" x2="800" y2="1100" />
          <line x1="1400" y1="200" x2="1400" y2="1100" />
        </g>
        <line x1="1100" y1="200" x2="1100" y2="1100" stroke="#DCCDB2" stroke-opacity="0.95" stroke-width="12" />
        <rect x="6" y="6" width="2188" height="1288" fill="none" stroke="#C8A97E" stroke-opacity="0.55" stroke-width="12" />
      </svg>
      <div class="court3d__net"><i class="court3d__mesh"></i><i class="court3d__post court3d__post--a"></i><i class="court3d__post court3d__post--b"></i></div>
    </div>
  </div>`;
}
