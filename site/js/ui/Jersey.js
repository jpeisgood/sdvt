// 우리 팀 유니폼 (실제 유니폼 사진을 본떠 그림)
// - 파란 몸통에 은은한 사선 무늬, 아래쪽 옆구리는 짙은 파랑
// - 보는 쪽 기준 왼소매는 주황, 오른소매는 파랑에 주황 소맷단과 태극기 패치
// - 주황 칼라, 가슴에 成德中校와 팀 로고, 흰 등번호에 주황 그림자
// - 선택되면 실루엣을 따라 형광 테두리 (작은 아이콘에서는 글자·로고·패치를 생략)
import { html, cx } from '../lib/html.js';

export const JERSEY_PATH =
  'M44 9C50 15 70 15 76 9L99 16L117 37L104 49L95 42C93 60 93 100 95 124Q60 130 25 124C27 100 27 60 25 42L16 49L3 37L21 16Z';

// 래글런 소매: 목둘레에서 겨드랑이까지
const SLEEVE_L = 'M42.5 10.2L21 16L3 37L16 49L25 42C29 30 35 19 42.5 10.2Z';
const SLEEVE_R = 'M77.5 10.2L99 16L117 37L104 49L95 42C91 30 85 19 77.5 10.2Z';
const CUFF_R = 'M117 37L104 49L100.2 44.9L113.2 32.9Z';
const FACETS_LIGHT = 'M25 56L60 37L95 56L95 66L60 47L25 66ZM25 104L60 85L95 104L95 112L60 93L25 112Z';
const FACETS_DARK = 'M25 80L60 61L95 80L95 91L60 72L25 91Z';

function KoreanFlag() {
  return html`<g transform="translate(101 28.5) rotate(42)">
    <rect x="-5" y="-3.4" width="10" height="6.8" rx="0.7" fill="#FFFFFF" stroke="#0E2A6E" stroke-width="0.45" />
    <path d="M-1.7 0A1.7 1.7 0 0 1 1.7 0Z" fill="#CD2E3A" />
    <path d="M-1.7 0A1.7 1.7 0 0 0 1.7 0Z" fill="#0047A0" />
    <g stroke="#1F2937" stroke-width="0.55" stroke-linecap="round">
      <path d="M-4.1 -2.4L-3.2 -1.6M4.1 -2.4L3.2 -1.6M-4.1 2.4L-3.2 1.6M4.1 2.4L3.2 1.6" />
    </g>
  </g>`;
}

/**
 * @param {{number?:number|string, name?:string, size?:number, selected?:boolean, serving?:boolean, dim?:boolean, detail?:boolean, title?:string}} props
 * detail: 가슴 글자·로고·태극기까지 그리기 (기본: 72px 이상일 때)
 */
export function Jersey({ number, name, size = 48, selected = false, serving = false, dim = false, detail, title, class: className }) {
  const num = number === null || number === undefined || number === '' ? '' : String(number);
  const big = detail ?? size >= 72;
  const twoDigits = num.length >= 2;
  const fontSize = big ? (twoDigits ? 38 : 44) : twoDigits ? 46 : 52;
  const numY = big ? 94 : 85;
  const shadow = big ? 2.2 : 3.2;
  const label = title || (name ? `${name}${num ? ` ${num}번` : ''} 유니폼` : num ? `${num}번 유니폼` : '유니폼');

  return html`<svg
    class=${cx('jersey', className, dim && 'is-dim')}
    width=${size}
    height=${Math.round(size * 1.07)}
    viewBox="-10 -8 140 150"
    role="img"
    aria-label=${label}
  >
    ${serving ? html`<ellipse class="jersey__serve-ring" cx="60" cy="136" rx="40" ry="7" />` : null}
    ${selected
      ? html`<g>
          <path d=${JERSEY_PATH} fill="none" stroke="var(--neon)" stroke-width="14" stroke-linejoin="round" filter="url(#neonGlow)" opacity="0.9" />
          <path d=${JERSEY_PATH} fill="none" stroke="var(--neon)" stroke-width="7" stroke-linejoin="round" />
        </g>`
      : null}

    <!-- 뒷목 안쪽 -->
    <path d="M44 9C50 4.2 70 4.2 76 9C70 12.6 50 12.6 44 9Z" fill="#0B2263" />
    <!-- 몸통 -->
    <path d=${JERSEY_PATH} fill="url(#jerseyFill)" />
    <g clip-path="url(#jerseyClip)">
      <path d=${FACETS_LIGHT} fill="#FFFFFF" opacity="0.07" />
      <path d=${FACETS_DARK} fill="#0A1C4A" opacity="0.14" />
      <rect x="20" y="40" width="80" height="92" fill="url(#jerseySide)" />
    </g>
    <!-- 소매 -->
    <path d=${SLEEVE_L} fill="url(#sleeveOrange)" />
    <path d="M5.8 34.2L18.8 46.2" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" opacity="0.95" />
    <path d=${SLEEVE_R} fill="#2457D8" />
    <path d=${CUFF_R} fill="var(--team-orange)" />
    <path d="M113.2 32.9L100.2 44.9" stroke="#FFFFFF" stroke-width="1.6" stroke-linecap="round" />
    <!-- 솔기와 외곽선 -->
    <path d="M25 42C29 30 35 19 42.5 10.2M95 42C91 30 85 19 77.5 10.2" fill="none" stroke="#0E2A6E" stroke-width="0.9" opacity="0.55" />
    <path d=${JERSEY_PATH} fill="none" stroke="#0E2A6E" stroke-width="2" stroke-linejoin="round" />
    <!-- 칼라 -->
    <path d="M44 9C50 15 70 15 76 9" fill="none" stroke="var(--team-orange)" stroke-width="5.5" stroke-linecap="round" />
    <path d="M44.8 12.5C50.8 18.2 69.2 18.2 75.2 12.5" fill="none" stroke="#FFFFFF" stroke-width="1.1" stroke-linecap="round" opacity="0.9" />

    ${big
      ? html`<g>
          <image href="./assets/team-logo.png" x="71" y="22" width="13" height="10.5" preserveAspectRatio="xMidYMid meet" />
          <${KoreanFlag} />
          <g class="jersey__chest" text-anchor="middle" font-weight="900" font-size="12.5" letter-spacing="0.6">
            <text x="61" y="62.2" fill="var(--team-orange)">成德中校</text>
            <text x="60" y="61" fill="#FFFFFF">成德中校</text>
          </g>
        </g>`
      : null}

    ${num
      ? html`<g font-family="Oswald, sans-serif" font-weight="700" text-anchor="middle" dominant-baseline="central" font-size=${fontSize} letter-spacing="-1">
          <text x=${60 + shadow} y=${numY + shadow} fill="var(--team-orange)">${num}</text>
          <text x="60" y=${numY} fill="#FFFFFF" stroke="var(--team-orange)" stroke-width=${big ? 1.4 : 2.6} paint-order="stroke">${num}</text>
        </g>`
      : null}
  </svg>`;
}

/** 이름이 붙은 유니폼 버튼 (선수 고르기용) */
export function JerseyChip({ player, selected, dim, onClick, size = 46, tag, disabled }) {
  return html`<button
    type="button"
    class=${cx('jersey-chip', selected && 'is-selected', dim && 'is-dim')}
    aria-pressed=${selected ? 'true' : 'false'}
    onClick=${onClick}
    disabled=${disabled}
    title=${player.name}
  >
    ${tag != null ? html`<span class="jersey-chip__tag num">${tag}</span>` : null}
    <${Jersey} class="jersey-chip__svg" number=${player.number} name=${player.name} size=${size} selected=${selected} />
    <span class="jersey-chip__name">${player.name}</span>
  </button>`;
}
