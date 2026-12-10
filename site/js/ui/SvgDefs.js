// 여러 SVG가 함께 쓰는 그라데이션, 필터, 모양 (문서에 한 번만 그린다)
import { html } from '../lib/html.js';
import { JERSEY_PATH } from './Jersey.js';

export function SvgDefs() {
  return html`<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false">
    <defs>
      <!-- 유니폼 몸통: 위는 밝은 파랑, 아래로 갈수록 짙어짐 -->
      <linearGradient id="jerseyFill" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#2D62E6" />
        <stop offset="0.55" stop-color="#2253D3" />
        <stop offset="1" stop-color="#1A41AE" />
      </linearGradient>
      <!-- 옆구리 그늘 -->
      <linearGradient id="jerseySide" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="#071433" stop-opacity="0.42" />
        <stop offset="0.2" stop-color="#071433" stop-opacity="0" />
        <stop offset="0.8" stop-color="#071433" stop-opacity="0" />
        <stop offset="1" stop-color="#071433" stop-opacity="0.42" />
      </linearGradient>
      <linearGradient id="sleeveOrange" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#FF8A2E" />
        <stop offset="1" stop-color="#EF6A10" />
      </linearGradient>
      <clipPath id="jerseyClip" clipPathUnits="userSpaceOnUse">
        <path d=${JERSEY_PATH} />
      </clipPath>
      <filter id="neonGlow" x="-30%" y="-30%" width="160%" height="160%">
        <feGaussianBlur stdDeviation="2.6" result="b" />
        <feMerge>
          <feMergeNode in="b" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>
      <!-- 코트용 (코트 SVG는 1 = 1m라서 흐림 정도를 m 단위로 따로 정한다) -->
      <filter id="neonGlowCourt" x="-20%" y="-20%" width="140%" height="140%">
        <feGaussianBlur stdDeviation="0.09" result="b" />
        <feMerge>
          <feMergeNode in="b" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>
      <pattern id="freeTex" width="0.6" height="0.6" patternUnits="userSpaceOnUse" patternTransform="rotate(90)">
        <rect width="0.6" height="0.6" fill="none" />
        <line x1="0" y1="0" x2="0" y2="0.6" stroke="#FFFFFF" stroke-opacity="0.035" stroke-width="0.3" />
      </pattern>
      <symbol id="volleyball" viewBox="-1 -1 2 2">
        <circle r="0.95" fill="#FFFFFF" />
        <path d="M-0.94 -0.12C-0.5-0.38 0.2-0.36 0.62-0.74L0.84-0.5C0.36-0.1-0.36 0.02-0.9 0.3Z" fill="#1F4FD1" />
        <path d="M-0.55 0.78C-0.3 0.3 0.25 0.06 0.94 0.12L0.9 0.42C0.36 0.38-0.1 0.55-0.28 0.92Z" fill="#FFD43B" />
        <circle r="0.95" fill="none" stroke="#0A1C4A" stroke-width="0.1" />
      </symbol>
    </defs>
  </svg>`;
}
