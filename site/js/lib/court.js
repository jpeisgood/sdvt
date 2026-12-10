// 배구 코트 좌표 (단위: 미터)
// 서브 기록은 "상대 진영"을 서버 쪽에서 바라본 모습으로 다룬다.
//   x: 0 = 왼쪽 사이드라인 … 9 = 오른쪽 사이드라인
//   y: 0 = 상대 엔드라인(깊은 쪽) … 9 = 네트
// 9칸 번호는 도어락 배열: 1 2 3 / 4 5 6 / 7 8 9  (1 = 왼쪽 위)
// 라인 위에 떨어진 공은 인(in)으로 본다.

export const COURT = {
  half: 9,          // 한쪽 진영 9m × 9m
  attack: 3,        // 어택라인: 네트에서 3m
  freeSide: 3,      // 사이드라인 바깥 표시 범위
  freeEnd: 3.5,     // 엔드라인 바깥 표시 범위
  oursShown: 2.2,   // 네트 아래로 보이는 우리 코트 폭
};

/** 서브 코트 SVG가 그리는 범위 */
export const SERVE_VIEW = {
  minX: -COURT.freeSide,
  minY: -COURT.freeEnd,
  width: COURT.half + COURT.freeSide * 2,
  height: COURT.freeEnd + COURT.half + COURT.oursShown,
};

export function isIn(x, y) {
  return x >= 0 && x <= COURT.half && y >= 0 && y <= COURT.half;
}

/** 코트 안 좌표의 구역 번호(1~9). 코트 밖이면 null */
export function zoneOf(x, y) {
  if (!isIn(x, y)) return null;
  const col = Math.min(2, Math.floor(x / 3));
  const row = Math.min(2, Math.floor(y / 3));
  return row * 3 + col + 1;
}

export function zoneRect(zone) {
  const i = zone - 1;
  return { x: (i % 3) * 3, y: Math.floor(i / 3) * 3, w: 3, h: 3 };
}

export function zoneCenter(zone) {
  const r = zoneRect(zone);
  return { x: r.x + 1.5, y: r.y + 1.5 };
}

/** 서브 한 개 판정: { result: 'in'|'out', zone, onTarget } */
export function judgeLanding(x, y, targetZone) {
  const zone = zoneOf(x, y);
  if (zone == null) return { result: 'out', zone: null, onTarget: false };
  return { result: 'in', zone, onTarget: targetZone != null && zone === targetZone };
}

/** 아웃 방향 설명 (기록 목록용) */
export function outSide(x, y) {
  const parts = [];
  if (y < 0) parts.push('엔드라인');
  if (x < 0) parts.push('왼쪽');
  if (x > COURT.half) parts.push('오른쪽');
  if (!parts.length && y > COURT.half) parts.push('네트 쪽');
  return parts.join(' ') || '';
}

/** 화면 좌표(SVG 이벤트) → 코트 미터 좌표 */
export function svgPoint(svg, clientX, clientY) {
  const pt = svg.createSVGPoint();
  pt.x = clientX;
  pt.y = clientY;
  const ctm = svg.getScreenCTM();
  if (!ctm) return null;
  const p = pt.matrixTransform(ctm.inverse());
  return { x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100 };
}
