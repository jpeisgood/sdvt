// 영상 올리기 전에 기기 안에서 줄이기 (720p, H.264 mp4, 1분에 약 10MB)
// - 변환 도구(Mediabunny, MPL-2.0)는 영상을 올릴 때만 불러온다. 버전 고정.
// - 휴대폰 원본(4K, HEVC .mov 등)도 어느 기기에서나 재생되는 mp4로 바꾼다.
// - 소리를 넣을 수 없는 브라우저면 소리 없이 만든다(분석에는 화면이 중요).

const LIB_URL = 'https://cdn.jsdelivr.net/npm/mediabunny@1.66.8/dist/bundles/mediabunny.min.mjs';

export const MAX_VIDEO_SEC = 60;
const VIDEO_BPS = 1_200_000; // 720p 화면
const AUDIO_BPS = 96_000;
const LONG_SIDE = 1280;
const SHORT_SIDE = 720;

let libPromise = null;
function loadLib() {
  if (!libPromise) {
    libPromise = import(LIB_URL).catch((err) => {
      libPromise = null;
      throw err;
    });
  }
  return libPromise;
}

const userError = (message) => Object.assign(new Error(message), { user: true });

/** 이 브라우저가 기기 안에서 영상을 줄일 수 있는지 */
export function canShrinkVideo() {
  return typeof window !== 'undefined' && 'VideoEncoder' in window && 'VideoDecoder' in window;
}

const even = (n) => Math.max(2, Math.round(n / 2) * 2);

/** 긴 변 1280 · 짧은 변 720 안으로 (키우지는 않는다) */
export function fitSize(w, h) {
  const landscape = w >= h;
  const scale = Math.min(1, (landscape ? LONG_SIDE : SHORT_SIDE) / w, (landscape ? SHORT_SIDE : LONG_SIDE) / h);
  return { width: even(w * scale), height: even(h * scale) };
}

/**
 * 영상 줄이기
 * @param {File} file
 * @param {{ onProgress?: (ratio:number)=>void, signal?: AbortSignal }} opts
 * @returns {Promise<{ blob: Blob, width:number, height:number, duration:number, fps:number, trimmed:boolean, sourceDuration:number, hasAudio:boolean }>}
 */
export async function shrinkVideo(file, { onProgress = () => {}, signal } = {}) {
  if (!canShrinkVideo()) {
    throw userError('이 브라우저에서는 영상을 줄일 수 없어요. 크롬이나 사파리 최신 버전에서 올려 주세요.');
  }
  let mb;
  try {
    mb = await loadLib();
  } catch {
    throw userError('영상 변환 도구를 불러오지 못했어요. 인터넷 연결을 확인하고 다시 해 주세요.');
  }
  const input = new mb.Input({ source: new mb.BlobSource(file), formats: mb.ALL_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack().catch(() => null);
    if (!track) throw userError('영상 파일이 아니거나 읽을 수 없는 영상이에요.');
    const sourceDuration = await input.computeDuration();
    if (!(sourceDuration > 0)) throw userError('영상 길이를 알 수 없어요.');
    const end = Math.min(sourceDuration, MAX_VIDEO_SEC);
    const { width, height } = fitSize(track.displayWidth, track.displayHeight);

    // 원래 초당 장면 수 (슬로모션 촬영처럼 너무 많으면 60으로)
    let fps = 30;
    try {
      const stats = await track.computePacketStats(90);
      if (stats?.averagePacketRate > 0) fps = stats.averagePacketRate;
    } catch {
      // 모르면 30
    }
    const outFps = fps > 61 ? 60 : null;

    const audioTrack = await input.getPrimaryAudioTrack().catch(() => null);
    const canAudio = audioTrack ? await mb.canEncodeAudio('aac').catch(() => false) : false;

    const output = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: 'in-memory' }), target: new mb.BufferTarget() });
    const conversion = await mb.Conversion.init({
      input,
      output,
      tracks: 'primary',
      video: {
        width,
        height,
        fit: 'contain',
        codec: 'avc',
        quality: new mb.Quality({ bitrate: VIDEO_BPS }),
        keyFrameInterval: 1, // 한 장면씩 넘기기와 시간 이동이 빠르게
        allowTransformationMetadata: false, // 세로 영상은 돌린 채로 저장
        forceTranscode: true,
        ...(outFps ? { frameRate: outFps } : {}),
      },
      audio: canAudio ? { codec: 'aac', quality: new mb.Quality({ bitrate: AUDIO_BPS }), numberOfChannels: 1 } : { discard: true },
      trim: { start: 0, end },
      showWarnings: false,
    });
    if (!conversion.isValid) {
      throw userError('이 기기에서는 이 영상을 바꿀 수 없어요. 다른 기기(노트북 크롬 등)에서 올려 주세요.');
    }
    conversion.onProgress = (p) => onProgress(Math.max(0, Math.min(1, p)));
    const cancel = () => conversion.cancel();
    signal?.addEventListener('abort', cancel, { once: true });
    try {
      await conversion.execute();
    } catch (err) {
      if (signal?.aborted) throw userError('영상 올리기를 멈췄어요.');
      throw err;
    } finally {
      signal?.removeEventListener('abort', cancel);
    }
    const buf = output.target.buffer;
    if (!buf) throw userError('영상을 만들지 못했어요.');
    return {
      blob: new Blob([buf], { type: 'video/mp4' }),
      width,
      height,
      duration: Math.round(end * 100) / 100,
      fps: Math.round((outFps || fps) * 100) / 100,
      trimmed: sourceDuration > MAX_VIDEO_SEC + 0.5,
      sourceDuration,
      hasAudio: Boolean(canAudio),
    };
  } catch (err) {
    if (err.user) throw err;
    throw userError(`영상을 바꾸지 못했어요. (${err.message || err})`);
  } finally {
    input.dispose?.();
  }
}

/** 목록에 쓸 작은 그림 (영상의 앞부분 한 장면, 긴 변 480px JPEG) */
export async function makePoster(blob, at = 1) {
  const url = URL.createObjectURL(blob);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  try {
    await new Promise((resolve, reject) => {
      video.onloadeddata = resolve;
      video.onerror = () => reject(new Error('POSTER_LOAD_FAILED'));
      video.src = url;
    });
    const t = Math.min(at, Math.max(0, (video.duration || 0) / 3));
    if (t > 0) {
      await new Promise((resolve) => {
        video.onseeked = resolve;
        video.currentTime = t;
      });
    }
    const scale = Math.min(1, 480 / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(2, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(2, Math.round(video.videoHeight * scale));
    canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.74));
  } catch {
    return null;
  } finally {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}

/** 유튜브 주소에서 영상 id 꺼내기 (youtu.be, watch?v=, shorts, live, embed) */
export function youtubeId(text) {
  const raw = String(text || '').trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(raw)) return raw;
  let url;
  try {
    url = new URL(raw.startsWith('http') ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^www\.|^m\.|^music\./, '');
  let id = null;
  if (host === 'youtu.be') id = url.pathname.split('/')[1];
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (url.pathname === '/watch') id = url.searchParams.get('v');
    else {
      const m = /^\/(?:shorts|live|embed|v)\/([^/?#]+)/.exec(url.pathname);
      if (m) id = m[1];
    }
  }
  return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
}

/** 0:23, 1:02:05. tenths면 0:02.5처럼 0.1초까지 (짧은 영상) */
export function fmtClock(sec, tenths = false) {
  const v = Math.max(0, Number(sec) || 0);
  const s = Math.floor(tenths ? Math.round(v * 10) / 10 : v);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, '0');
  const base = h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
  return tenths ? `${base}.${Math.floor((Math.round(v * 10) % 10 + 10) % 10)}` : base;
}

/** 0.0MB */
export function fmtBytes(n) {
  if (n == null) return '—';
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(2)}GB`;
  if (n >= 1024 ** 2) return `${(n / 1024 ** 2).toFixed(n >= 100 * 1024 ** 2 ? 0 : 1)}MB`;
  return `${Math.max(1, Math.round(n / 1024))}KB`;
}
