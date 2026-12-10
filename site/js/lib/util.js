// 작은 도구 모음

export function uuid() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const hex = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** 받침 여부에 따라 조사 고르기: josa('윤서', '은/는') → '윤서는' */
export function josa(word, pair) {
  const [withBatchim, without] = pair.split('/');
  if (!word) return '';
  const last = word.charCodeAt(word.length - 1);
  if (last < 0xac00 || last > 0xd7a3) return `${word}${without}`;
  const hasBatchim = (last - 0xac00) % 28 !== 0;
  return `${word}${hasBatchim ? withBatchim : without}`;
}

/** 부를 때 쓰는 이름: 3글자 이름이면 성을 뺀다 ('하윤서' → '윤서') */
export function callName(name = '') {
  const n = name.trim();
  if (n.length === 3 && /^[가-힣]+$/.test(n)) return n.slice(1);
  return n;
}

/** 소수 → '62%' */
export function pct(num, den, digits = 0) {
  if (!den) return '–';
  return `${((num / den) * 100).toFixed(digits)}%`;
}

export function pctValue(num, den) {
  return den ? (num / den) * 100 : null;
}

/** 날짜 문자열로 정해지는 가벼운 난수 (멘트가 화면마다 바뀌지 않게) */
export function seededPick(list, seedText) {
  let h = 2166136261;
  for (let i = 0; i < seedText.length; i += 1) {
    h ^= seedText.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return list[Math.abs(h) % list.length];
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export function groupBy(list, keyFn) {
  const map = new Map();
  for (const item of list) {
    const k = keyFn(item);
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(item);
  }
  return map;
}

/** 이미지 파일을 긴 변 maxSide 픽셀의 JPEG Blob으로 줄이기 */
export async function shrinkImage(file, maxSide = 1200, quality = 0.84) {
  const bitmap = await createImageBitmap(file).catch(() => null);
  let width;
  let height;
  let source;
  if (bitmap) {
    ({ width, height } = bitmap);
    source = bitmap;
  } else {
    const url = URL.createObjectURL(file);
    try {
      source = await new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('IMAGE_LOAD_FAILED'));
        img.src = url;
      });
      width = source.naturalWidth;
      height = source.naturalHeight;
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  const scale = Math.min(1, maxSide / Math.max(width, height));
  const w = Math.round(width * scale);
  const h = Math.round(height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  canvas.getContext('2d').drawImage(source, 0, 0, w, h);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('IMAGE_ENCODE_FAILED'))), 'image/jpeg', quality);
  });
}
