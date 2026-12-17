// 피드백존 > 영상 분석
// - 짧은 영상(1분까지)은 기기 안에서 720p로 줄여 직접 올리고, 긴 경기 영상은 유튜브 링크로 붙인다.
// - 영상은 감독님과 기록 담당이 올린다. 시간 피드백은 팀원 모두 남긴다.
// - 시간 피드백을 누르면 그 장면으로 간다. 느리게 보기, 한 장면씩 넘기기, 선수 태그.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { html, cx } from '../lib/html.js';
import { Icon } from '../ui/icons.js';
import { Jersey } from '../ui/Jersey.js';
import { Empty, Sheet } from '../ui/common.js';
import { Author, whenText } from '../ui/Comments.js';
import { useStore, isAdmin, canRecord, refreshStorageUsed, toast } from '../data/store.js';
import { myId, useAuthorOf, fileDate } from '../data/feed.js';
import {
  addVideoNote,
  addYoutubeVideo,
  byVideoDate,
  deleteVideo,
  deleteVideoNote,
  liveVideos,
  removeVideoFile,
  restoreVideo,
  updateVideo,
  uploadVideo,
  useVideoUrls,
} from '../data/media.js';
import { MAX_VIDEO_SEC, canShrinkVideo, fmtBytes, fmtClock, youtubeId } from '../lib/video.js';
import { fmtKoDate, todayKST } from '../lib/dates.js';
import { navigate, onLinkClick } from '../lib/router.js';

const FREE_BYTES = 1024 ** 3; // 무료 저장 공간 1GB (사진·영상 합계)
const RATES = [0.25, 0.5, 1];
const ytThumb = (id) => `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;

export function MediaNotReady() {
  const admin = useStore((s) => isAdmin(s));
  return html`<div class="card card--pad notice notice--warn">
    <${Icon} name="alert" />
    <div>
      <p><b>영상 분석 표가 아직 없어요.</b></p>
      <p class="muted small">
        ${admin
          ? 'Supabase에 표를 한 번 추가해야 쓸 수 있어요. README의 "10단계. 감독 락커·영상 분석 표 추가"를 따라 해 주세요.'
          : '감독님이 준비를 마치면 여기서 영상을 보고 피드백할 수 있어요.'}
      </p>
    </div>
  </div>`;
}

/** 피드백존 안의 영상 분석 (#/feedback/video, #/feedback/video/<id>) */
export function VideoZone({ route }) {
  const id = route.parts[2];
  const ready = useStore((s) => s.mediaReady);
  if (!ready) return html`<${MediaNotReady} />`;
  if (id) return html`<${VideoViewer} key=${id} id=${id} />`;
  return html`<${VideoList} />`;
}

// ---------------------------------------------------------------------------
// 저장 공간 막대
// ---------------------------------------------------------------------------
function StorageMeter() {
  const used = useStore((s) => s.storageUsed);
  useEffect(() => {
    refreshStorageUsed();
  }, []);
  if (used == null) return null;
  const ratio = Math.min(1, used / FREE_BYTES);
  const tone = ratio >= 0.9 ? 'miss' : ratio >= 0.7 ? 'hit' : 'ok';
  return html`<div class=${cx('storage-meter', `is-${tone}`)} role="group" aria-label="저장 공간">
    <div class="storage-meter__text">
      <span>저장 공간 <span class="muted">(사진·영상 합계)</span></span>
      <b class="num">${fmtBytes(used)} / 1GB</b>
    </div>
    <div class="storage-meter__bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow=${Math.round(ratio * 100)}>
      <span style=${`width:${Math.max(2, ratio * 100)}%`}></span>
    </div>
    ${ratio >= 0.9
      ? html`<p class="small storage-meter__warn">거의 찼어요. 긴 영상은 유튜브 링크로 붙이고, 지운 영상의 파일을 비워 주세요.</p>`
      : null}
  </div>`;
}

// ---------------------------------------------------------------------------
// 목록
// ---------------------------------------------------------------------------
function VideoList() {
  const { videos, notes, players, recorder, admin } = useStore((s) => ({
    videos: s.videos,
    notes: s.videoNotes,
    players: s.players,
    recorder: canRecord(s),
    admin: isAdmin(s),
  }));
  const [sheet, setSheet] = useState(null); // 'file' | 'youtube'
  const [who, setWho] = useState('');
  const [showDeleted, setShowDeleted] = useState(false);

  const live = useMemo(() => liveVideos(videos).sort(byVideoDate), [videos]);
  const shown = who ? live.filter((v) => (v.player_ids || []).includes(who)) : live;
  const deleted = videos.filter((v) => v.deleted_at).sort(byVideoDate);
  const noteCount = useMemo(() => {
    const m = new Map();
    for (const n of notes) if (!n.deleted_at) m.set(n.video_id, (m.get(n.video_id) || 0) + 1);
    return m;
  }, [notes]);
  const tagged = useMemo(() => {
    const ids = new Set(live.flatMap((v) => v.player_ids || []));
    return players.filter((p) => ids.has(p.id)).sort((a, b) => (a.number ?? 999) - (b.number ?? 999));
  }, [live, players]);
  const posters = useVideoUrls(shown.filter((v) => v.kind === 'file').map((v) => v.poster_path));

  return html`<div class="video-zone">
    <div class="video-toolbar">
      ${recorder
        ? html`<div class="row row--wrap">
            <button type="button" class="btn btn--accent btn--lg" onClick=${() => setSheet('file')}><${Icon} name="upload" /> 짧은 영상 올리기</button>
            <button type="button" class="btn btn--lg" onClick=${() => setSheet('youtube')}><${Icon} name="link" /> 유튜브 링크 붙이기</button>
          </div>`
        : html`<p class="muted small">영상은 감독님과 기록 담당이 올려요. 영상을 열고 장면마다 피드백을 남겨 보세요.</p>`}
      ${recorder ? html`<${StorageMeter} />` : null}
    </div>

    ${tagged.length
      ? html`<label class="video-filter">
          <span class="muted small">선수</span>
          <select class="select" value=${who} onChange=${(e) => setWho(e.currentTarget.value)}>
            <option value="">모두 (${live.length})</option>
            ${tagged.map((p) => html`<option value=${p.id}>${p.number != null ? `${p.number}번 ` : ''}${p.name}</option>`)}
          </select>
        </label>`
      : null}

    ${shown.length
      ? html`<ul class="video-grid">
          ${shown.map(
            (v) => html`<li key=${v.id}>
              <a class="video-card" href=${`#/feedback/video/${v.id}`} onClick=${onLinkClick}>
                <span class=${cx('video-card__thumb', v.kind === 'youtube' && 'is-yt')}>
                  ${v.kind === 'youtube'
                    ? html`<img src=${ytThumb(v.youtube_id)} alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" />`
                    : posters[v.poster_path]
                      ? html`<img src=${posters[v.poster_path]} alt="" loading="lazy" decoding="async" />`
                      : null}
                  <span class="video-card__play"><${Icon} name=${v.kind === 'youtube' ? 'link' : 'play'} size=${22} /></span>
                  ${v.duration_sec ? html`<span class="video-card__dur num">${fmtClock(v.duration_sec)}</span>` : null}
                  ${v.kind === 'youtube' ? html`<span class="video-card__src">유튜브</span>` : null}
                </span>
                <span class="video-card__title">${v.title}</span>
                <span class="video-card__meta">
                  ${fmtKoDate(v.video_date, { year: v.video_date.slice(0, 4) !== todayKST().slice(0, 4) })}
                  · 피드백 ${noteCount.get(v.id) || 0}
                  ${v._sync === 'pending' ? ' · 저장 중' : v._sync === 'failed' ? ' · 저장 실패' : ''}
                </span>
                ${(v.player_ids || []).length ? html`<${PlayerTags} ids=${v.player_ids} players=${players} max=${4} />` : null}
              </a>
            </li>`,
          )}
        </ul>`
      : html`<div class="card">
          <${Empty}
            icon="video"
            title=${who ? '이 선수가 나온 영상이 아직 없어요' : '아직 영상이 없어요'}
            text=${recorder ? '연습 장면을 1분 안으로 찍어서 올리거나, 긴 경기 영상은 유튜브 링크로 붙여 보세요.' : '감독님이나 기록 담당이 영상을 올리면 여기에 모여요.'}
          />
        </div>`}

    ${(admin || recorder) && deleted.length
      ? html`<section class="video-deleted">
          <button type="button" class="btn btn--ghost btn--sm" aria-expanded=${String(showDeleted)} onClick=${() => setShowDeleted(!showDeleted)}>
            <${Icon} name="trash" size=${16} /> 지운 영상 ${deleted.length}개 ${showDeleted ? '접기' : '보기'}
          </button>
          ${showDeleted ? html`<${DeletedVideos} list=${deleted} admin=${admin} />` : null}
        </section>`
      : null}

    ${sheet === 'file' ? html`<${UploadVideoSheet} onClose=${() => setSheet(null)} />` : null}
    ${sheet === 'youtube' ? html`<${YoutubeSheet} onClose=${() => setSheet(null)} />` : null}
  </div>`;
}

function PlayerTags({ ids, players, max = 30 }) {
  const list = ids.map((id) => players.find((p) => p.id === id)).filter(Boolean);
  const rest = list.length - max;
  return html`<span class="video-tags">
    ${list.slice(0, max).map((p) => html`<span class="video-tag" key=${p.id}>${p.number != null ? `${p.number}번 ` : ''}${p.name}</span>`)}
    ${rest > 0 ? html`<span class="video-tag">+${rest}</span>` : null}
  </span>`;
}

/** 지운 영상: 되살리기, 감독님은 파일 비우기 */
function DeletedVideos({ list, admin }) {
  const [busy, setBusy] = useState(null);
  async function purge(v) {
    const ok = window.confirm(
      `"${v.title}" 영상 파일을 완전히 지울까요?\n\n저장 공간 ${fmtBytes(v.size_bytes)}가 비워져요. 파일은 되살릴 수 없어요.\n영상 정보와 시간 피드백 글은 남아요.`,
    );
    if (!ok) return;
    setBusy(v.id);
    try {
      if (await removeVideoFile(v)) toast('영상 파일을 비웠어요.');
    } catch (err) {
      toast(err.user ? err.message : `파일을 지우지 못했어요. (${err.message})`, { kind: 'error', ttl: 6000 });
    } finally {
      setBusy(null);
    }
  }
  return html`<ul class="video-deleted__list">
    ${list.map(
      (v) => html`<li key=${v.id}>
        <span class="grow">
          <b>${v.title}</b>
          <span class="muted small"> · ${fmtKoDate(v.video_date)}${v.kind === 'file' ? ` · ${fmtBytes(v.size_bytes)}` : ' · 유튜브'}${v.file_removed_at ? ' · 파일 비움' : ''}</span>
        </span>
        ${!v.file_removed_at ? html`<button type="button" class="btn btn--sm" onClick=${() => restoreVideo(v.id)}><${Icon} name="undo" size=${16} /> 되살리기</button>` : null}
        ${admin && v.kind === 'file' && !v.file_removed_at
          ? html`<button type="button" class="btn btn--sm btn--ghost video-deleted__purge" disabled=${busy === v.id} onClick=${() => purge(v)}>
              <${Icon} name="trash" size=${16} /> 파일 비우기
            </button>`
          : null}
      </li>`,
    )}
  </ul>`;
}

// ---------------------------------------------------------------------------
// 올리기·고치기 양식
// ---------------------------------------------------------------------------
function TagPick({ value, onChange }) {
  const players = useStore((s) => s.players);
  const active = players.filter((p) => !p.deleted_at).sort((a, b) => (a.number ?? 999) - (b.number ?? 999));
  // 빠르게 여러 명을 눌러도 빠지지 않게 늘 최신 목록에서 바꾼다
  const toggle = (id) => onChange((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));
  return html`<div class="field">
    <span class="field__label">영상에 나온 선수 <span class="field__hint">${value.length ? `${value.length}명` : '선택'}</span></span>
    <div class="tag-pick" role="group" aria-label="영상에 나온 선수">
      ${active.map(
        (p) => html`<button type="button" key=${p.id} class=${cx('tag-pick__item', value.includes(p.id) && 'is-on')} aria-pressed=${String(value.includes(p.id))} onClick=${() => toggle(p.id)}>
          <${Jersey} number=${p.number} size=${30} selected=${value.includes(p.id)} />
          <span>${p.name}</span>
        </button>`,
      )}
    </div>
  </div>`;
}

function MetaFields({ f, set, disabled }) {
  return html`<label class="field">
      <span class="field__label">제목 *</span>
      <input class="input" type="text" maxlength="60" placeholder="예) 리시브 연습 · 앞차 자리" value=${f.title} onInput=${(e) => set({ title: e.currentTarget.value })} disabled=${disabled} required />
    </label>
    <label class="field">
      <span class="field__label">찍은 날</span>
      <input class="input" type="date" value=${f.video_date} max=${todayKST()} onInput=${(e) => set({ video_date: e.currentTarget.value })} disabled=${disabled} />
    </label>
    <${TagPick} value=${f.player_ids} onChange=${(fn) => set((p) => ({ player_ids: fn(p.player_ids) }))} />
    <label class="field">
      <span class="field__label">메모 <span class="field__hint">선택 · 300자</span></span>
      <textarea class="input" rows="2" maxlength="300" placeholder="예) 서브 리시브 때 발 위치를 봐 주세요" value=${f.memo} onInput=${(e) => set({ memo: e.currentTarget.value })} disabled=${disabled}></textarea>
    </label>`;
}

/** 고른 영상의 길이 미리 알아보기 (모르면 null) */
function probeDuration(file) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement('video');
    const done = (d) => {
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(d) && d > 0 ? d : null);
    };
    v.preload = 'metadata';
    v.onloadedmetadata = () => done(v.duration);
    v.onerror = () => done(null);
    setTimeout(() => done(null), 8000);
    v.src = url;
  });
}

const STAGE_TEXT = { shrink: '영상 줄이는 중', upload: '올리는 중', save: '저장하는 중' };

function UploadVideoSheet({ onClose }) {
  const [file, setFile] = useState(null);
  const [srcDur, setSrcDur] = useState(null);
  const [f, setF] = useState({ title: '', video_date: todayKST(), player_ids: [], memo: '' });
  const [stage, setStage] = useState(null); // {stage, ratio}
  const [error, setError] = useState('');
  const abortRef = useRef(null);
  const set = (patch) => setF((p) => ({ ...p, ...(typeof patch === 'function' ? patch(p) : patch) }));
  const supported = canShrinkVideo();

  async function pick(e) {
    const fl = e.currentTarget.files?.[0] || null;
    setError('');
    setFile(fl);
    setSrcDur(null);
    if (!fl) return;
    set({ video_date: fileDate(fl), title: f.title || fl.name.replace(/\.[^.]+$/, '').slice(0, 60) });
    setSrcDur(await probeDuration(fl));
  }

  async function submit(e) {
    e.preventDefault();
    if (!file || stage) return;
    if (!f.title.trim()) return setError('영상 제목을 적어 주세요.');
    setError('');
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setStage({ stage: 'shrink', ratio: 0 });
    try {
      const res = await uploadVideo(file, f, (st, ratio) => setStage({ stage: st, ratio }), ctrl.signal);
      if (!res) {
        setStage(null);
        return;
      }
      toast(res.trimmed ? `앞 1분만 올렸어요. (${fmtBytes(res.size)})` : `영상을 올렸어요. (${fmtBytes(res.size)})`);
      onClose();
      navigate(`/feedback/video/${res.id}`);
    } catch (err) {
      setStage(null);
      setError(err.user ? err.message : `영상을 올리지 못했어요. (${err.message})`);
    } finally {
      abortRef.current = null;
    }
  }

  const pct = stage?.stage === 'shrink' ? Math.round((stage.ratio || 0) * 100) : null;
  return html`<${Sheet}
    title="짧은 영상 올리기"
    onClose=${stage ? () => {} : onClose}
    footer=${stage
      ? html`<div class="video-progress" role="status">
          <div class="video-progress__text">
            <span><${Icon} name="refresh" class="spin" size=${16} /> ${STAGE_TEXT[stage.stage]}${pct != null ? ` ${pct}%` : '…'}</span>
            ${stage.stage === 'shrink' ? html`<button type="button" class="btn btn--sm btn--ghost" onClick=${() => abortRef.current?.abort()}>멈추기</button>` : null}
          </div>
          <div class="video-progress__bar"><span style=${`width:${stage.stage === 'shrink' ? pct : 100}%`}></span></div>
          <p class="muted small">화면을 닫거나 다른 앱으로 가면 멈출 수 있어요. 잠깐만 기다려 주세요.</p>
        </div>`
      : html`<button type="submit" form="video-upload-form" class="btn btn--accent btn--lg btn--block" disabled=${!file || !supported}>
          <${Icon} name="upload" /> ${file ? '줄여서 올리기' : '영상을 골라 주세요'}
        </button>`}
  >
    <form id="video-upload-form" class="photo-form" onSubmit=${submit}>
      ${!supported
        ? html`<p class="form-error">이 브라우저에서는 영상을 줄일 수 없어요. 크롬이나 사파리 최신 버전에서 올려 주세요.</p>`
        : null}
      ${error ? html`<p class="form-error" role="alert">${error}</p>` : null}
      <label class="upload-drop">
        <input type="file" accept="video/*" onChange=${pick} disabled=${Boolean(stage) || !supported} />
        <${Icon} name="video" size=${28} />
        <span><b>${file ? '다른 영상 고르기' : '영상 고르기'}</b> (1분까지)</span>
        <span class="muted small">올리기 전에 이 기기에서 720p로 줄여요. 1분에 약 10MB예요.</span>
      </label>
      ${file
        ? html`<p class="video-picked small">
            <${Icon} name="video" size=${16} /> ${file.name} · ${fmtBytes(file.size)}${srcDur ? ` · ${fmtClock(srcDur)}` : ''}
            ${srcDur && srcDur > MAX_VIDEO_SEC + 0.5
              ? html`<span class="video-picked__warn">1분이 넘어서 앞 1분만 올라가요. 긴 영상은 유튜브 링크로 붙여 주세요.</span>`
              : null}
          </p>`
        : null}
      <${MetaFields} f=${f} set=${set} disabled=${Boolean(stage)} />
      <p class="muted small">학생 얼굴이 나오는 영상이에요. 팀원만 볼 수 있고, 바깥 주소로는 열리지 않아요.</p>
    </form>
  </${Sheet}>`;
}

function YoutubeSheet({ onClose }) {
  const [url, setUrl] = useState('');
  const [f, setF] = useState({ title: '', video_date: todayKST(), player_ids: [], memo: '' });
  const [error, setError] = useState('');
  const set = (patch) => setF((p) => ({ ...p, ...(typeof patch === 'function' ? patch(p) : patch) }));
  const yt = youtubeId(url);

  function submit(e) {
    e.preventDefault();
    setError('');
    try {
      const id = addYoutubeVideo({ ...f, url });
      if (!id) return;
      toast('유튜브 영상을 붙였어요.');
      onClose();
      navigate(`/feedback/video/${id}`);
    } catch (err) {
      setError(err.user ? err.message : `붙이지 못했어요. (${err.message})`);
    }
  }

  return html`<${Sheet}
    title="유튜브 링크 붙이기"
    onClose=${onClose}
    footer=${html`<button type="submit" form="video-yt-form" class="btn btn--accent btn--lg btn--block" disabled=${!yt}>
      <${Icon} name="link" /> ${yt ? '붙이기' : '유튜브 주소를 붙여 주세요'}
    </button>`}
  >
    <form id="video-yt-form" class="photo-form" onSubmit=${submit}>
      ${error ? html`<p class="form-error" role="alert">${error}</p>` : null}
      <label class="field">
        <span class="field__label">유튜브 주소 * <span class="field__hint">${url && !yt ? '알아볼 수 없는 주소예요' : yt ? '확인했어요' : ''}</span></span>
        <input class="input" type="url" inputmode="url" placeholder="https://youtu.be/..." value=${url} onInput=${(e) => setUrl(e.currentTarget.value)} autocomplete="off" />
      </label>
      ${yt ? html`<img class="video-yt-preview" src=${ytThumb(yt)} alt="유튜브 영상 미리보기" referrerpolicy="no-referrer" />` : null}
      <p class="muted small">유튜브에 올릴 때 공개 범위를 꼭 <b>일부 공개</b>로 해 주세요. 그러면 주소를 아는 사람만 볼 수 있어요.</p>
      <${MetaFields} f=${f} set=${set} />
    </form>
  </${Sheet}>`;
}

function EditVideoSheet({ video, onClose }) {
  const [f, setF] = useState({ title: video.title, video_date: video.video_date, player_ids: video.player_ids || [], memo: video.memo || '' });
  const set = (patch) => setF((p) => ({ ...p, ...(typeof patch === 'function' ? patch(p) : patch) }));
  function submit(e) {
    e.preventDefault();
    if (!f.title.trim()) return;
    updateVideo(video.id, f);
    toast('영상 정보를 고쳤어요.');
    onClose();
  }
  return html`<${Sheet}
    title="영상 정보 고치기"
    onClose=${onClose}
    footer=${html`<button type="submit" form="video-edit-form" class="btn btn--primary btn--lg btn--block" disabled=${!f.title.trim()}><${Icon} name="check" /> 저장</button>`}
  >
    <form id="video-edit-form" class="photo-form" onSubmit=${submit}>
      <${MetaFields} f=${f} set=${set} />
    </form>
  </${Sheet}>`;
}

// ---------------------------------------------------------------------------
// 재생기: 직접 올린 영상 / 유튜브. 둘 다 같은 조종 손잡이(ctrl)를 내놓는다.
// ---------------------------------------------------------------------------
function FilePlayer({ src, poster, ctrlRef, onTime, onDuration, onPaused }) {
  const ref = useRef(null);
  useEffect(() => {
    const v = ref.current;
    if (!v) return undefined;
    ctrlRef.current = {
      kind: 'file',
      time: () => v.currentTime || 0,
      seek: (t) => {
        v.currentTime = Math.max(0, Math.min(t, (v.duration || t) - 0.001));
        onTime(v.currentTime);
      },
      play: () => v.play().catch(() => {}),
      pause: () => v.pause(),
      paused: () => v.paused,
      setRate: (r) => {
        v.playbackRate = r;
      },
      fullscreen: () => {
        if (v.requestFullscreen) v.requestFullscreen().catch(() => {});
        else v.webkitEnterFullscreen?.();
      },
    };
    let raf = 0;
    const tick = () => {
      onTime(v.currentTime);
      if (!v.paused) raf = requestAnimationFrame(tick);
    };
    const onPlay = () => {
      onPaused(false);
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(tick);
    };
    const onPause = () => {
      onPaused(true);
      onTime(v.currentTime);
    };
    const onMeta = () => onDuration(v.duration);
    const onSeeked = () => onTime(v.currentTime);
    v.addEventListener('play', onPlay);
    v.addEventListener('pause', onPause);
    v.addEventListener('ended', onPause);
    v.addEventListener('loadedmetadata', onMeta);
    v.addEventListener('seeked', onSeeked);
    return () => {
      cancelAnimationFrame(raf);
      v.removeEventListener('play', onPlay);
      v.removeEventListener('pause', onPause);
      v.removeEventListener('ended', onPause);
      v.removeEventListener('loadedmetadata', onMeta);
      v.removeEventListener('seeked', onSeeked);
      ctrlRef.current = null;
    };
  }, [src]);
  return html`<video
    class="video-stage__media"
    ref=${ref}
    src=${src}
    poster=${poster || undefined}
    playsinline
    preload="auto"
    onClick=${() => (ref.current?.paused ? ref.current.play() : ref.current?.pause())}
  ></video>`;
}

const YT_ERRORS = {
  2: '유튜브 주소가 올바르지 않아요. 링크를 다시 붙여 주세요.',
  100: '영상을 찾을 수 없어요. 비공개로 바꿨거나 지운 영상일 수 있어요. "일부 공개"로 두어야 해요.',
  101: '영상 주인이 다른 사이트에서 재생하지 못하게 막아 두었어요. 유튜브에서 열어 주세요.',
  150: '영상 주인이 다른 사이트에서 재생하지 못하게 막아 두었어요. 유튜브에서 열어 주세요.',
  153: '이 브라우저가 유튜브에 필요한 정보를 보내지 않았어요. 다른 브라우저에서 열거나 유튜브에서 열어 주세요.',
  load: '유튜브 재생기를 불러오지 못했어요. 인터넷 연결을 확인해 주세요.',
};

let ytApi = null;
function loadYoutubeApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (!ytApi) {
    ytApi = new Promise((resolve, reject) => {
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        prev?.();
        resolve(window.YT);
      };
      const s = document.createElement('script');
      s.src = 'https://www.youtube.com/iframe_api';
      s.async = true;
      s.onerror = () => {
        ytApi = null;
        reject(new Error('YT_LOAD_FAILED'));
      };
      document.head.appendChild(s);
    });
  }
  return ytApi;
}

function YoutubePlayer({ videoId, ctrlRef, onTime, onDuration, onPaused }) {
  const host = useRef(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let player = null;
    let timer = 0;
    let alive = true;
    loadYoutubeApi()
      .then((YT) => {
        if (!alive || !host.current) return;
        const el = document.createElement('div');
        host.current.appendChild(el);
        player = new YT.Player(el, {
          videoId,
          host: 'https://www.youtube-nocookie.com',
          playerVars: { playsinline: 1, rel: 0, modestbranding: 1 },
          events: {
            onReady: () => {
              onDuration(player.getDuration());
              ctrlRef.current = {
                kind: 'youtube',
                time: () => player.getCurrentTime() || 0,
                seek: (t) => {
                  player.seekTo(Math.max(0, t), true);
                  onTime(t);
                },
                play: () => player.playVideo(),
                pause: () => player.pauseVideo(),
                paused: () => player.getPlayerState() !== YT.PlayerState.PLAYING,
                setRate: (r) => player.setPlaybackRate(r),
                fullscreen: null,
              };
              timer = setInterval(() => onTime(player.getCurrentTime() || 0), 250);
            },
            onStateChange: (e) => {
              onPaused(e.data !== YT.PlayerState.PLAYING);
              if (e.data === YT.PlayerState.PLAYING) onDuration(player.getDuration());
            },
            onError: (e) => setFailed(e?.data || true),
          },
        });
      })
      .catch(() => alive && setFailed('load'));
    return () => {
      alive = false;
      clearInterval(timer);
      ctrlRef.current = null;
      try {
        player?.destroy();
      } catch {
        // 무시
      }
    };
  }, [videoId]);
  // 유튜브가 만든 iframe은 Preact가 모르는 요소라, 안내문은 옆에 따로 그린다 (같은 div를 재사용하면 iframe이 남는다)
  return html`<div class="video-stage__yt" ref=${host} hidden=${Boolean(failed)}></div>
    ${failed
      ? html`<div class="video-stage__msg" role="alert">
          <p>유튜브 영상을 여기서 재생하지 못했어요.</p>
          <p class="muted small">${YT_ERRORS[failed] || '인터넷 연결을 확인하거나, 유튜브에서 영상이 "일부 공개"인지 확인해 주세요.'}</p>
          <a class="btn btn--sm" href=${`https://youtu.be/${videoId}`} target="_blank" rel="noopener noreferrer">유튜브에서 열기</a>
        </div>`
      : null}`;
}

// ---------------------------------------------------------------------------
// 영상 하나 보기
// ---------------------------------------------------------------------------
function VideoViewer({ id }) {
  const { video, notes, players, me, admin, recorder, loaded } = useStore((s) => ({
    video: s.videos.find((v) => v.id === id) || null,
    notes: s.videoNotes,
    players: s.players,
    me: myId(s),
    admin: isAdmin(s),
    recorder: canRecord(s),
    loaded: s.feedLoaded,
  }));
  const authorOf = useAuthorOf();
  const ctrl = useRef(null);
  const [t, setT] = useState(0);
  const [dur, setDur] = useState(video?.duration_sec || 0);
  const [paused, setPaused] = useState(true);
  const [rate, setRate] = useState(1);
  const [editing, setEditing] = useState(false);
  const urls = useVideoUrls(video?.kind === 'file' && !video.file_removed_at ? [video.path, video.poster_path] : []);

  const list = useMemo(
    () => notes.filter((n) => n.video_id === id && !n.deleted_at).sort((a, b) => a.at_sec - b.at_sec || (a.created_at < b.created_at ? -1 : 1)),
    [notes, id],
  );

  // 키보드: 스페이스 재생/멈춤, ←/→ 한 장면 (글 쓰는 중에는 안 함)
  useEffect(() => {
    const onKey = (e) => {
      if (!video || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target.closest?.('input, textarea, select, [contenteditable], .sheet')) return;
      if (e.key === ' ') {
        if (e.target.closest?.('button, a')) return; // 버튼 위 스페이스는 그 버튼을 누른다
        e.preventDefault();
        toggle();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        step(-1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        step(1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [video?.id]);

  if (!video) {
    return html`<div class="card">
      <${Empty} icon="video" title=${loaded ? '영상을 찾을 수 없어요' : '불러오는 중…'} text=${loaded ? '지웠거나 주소가 바뀐 영상이에요.' : ''}>
        <a class="btn" href="#/feedback/video" onClick=${onLinkClick}><${Icon} name="left" size=${16} /> 영상 목록</a>
      </${Empty}>
    </div>`;
  }

  const isFile = video.kind === 'file';
  const fps = Number(video.fps) || 30;
  const stepSec = isFile ? 1 / fps : 0.5;
  const canEdit = recorder && (video.uploaded_by === me || admin);
  const uploader = authorOf(video.uploaded_by);
  const length = dur || Number(video.duration_sec) || 0;
  const fine = isFile || (length > 0 && length < 600); // 짧은 영상은 0.1초까지 보여 준다

  function toggle() {
    const c = ctrl.current;
    if (!c) return;
    if (c.paused()) c.play();
    else c.pause();
  }
  function step(dir) {
    const c = ctrl.current;
    if (!c) return;
    c.pause();
    c.seek(c.time() + dir * stepSec);
  }
  function seek(sec) {
    const c = ctrl.current;
    if (!c) return;
    c.seek(sec);
  }
  function jumpTo(sec) {
    const c = ctrl.current;
    if (!c) return;
    c.pause();
    c.seek(Math.max(0, sec - (isFile ? 0 : 0.2)));
    document.querySelector('.video-stage')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  function pickRate(r) {
    setRate(r);
    ctrl.current?.setRate(r);
  }

  return html`<div class="video-view">
    <div class="video-view__top">
      <a class="btn btn--ghost btn--sm" href="#/feedback/video" onClick=${onLinkClick}><${Icon} name="left" size=${16} /> 영상 목록</a>
      ${canEdit
        ? html`<div class="row">
            <button type="button" class="btn btn--ghost btn--sm" onClick=${() => setEditing(true)}><${Icon} name="edit" size=${16} /> 고치기</button>
            <button
              type="button"
              class="btn btn--ghost btn--sm btn--icon"
              aria-label="영상 지우기"
              onClick=${() => {
                if (window.confirm(`"${video.title}" 영상을 지울까요? (지운 영상 목록에서 되살릴 수 있어요)`)) {
                  deleteVideo(video.id);
                  navigate('/feedback/video');
                }
              }}
            >
              <${Icon} name="trash" size=${16} />
            </button>
          </div>`
        : null}
    </div>

    <header class="video-view__head">
      <h2 class="video-view__title">${video.title}</h2>
      <p class="muted small">
        ${fmtKoDate(video.video_date)} · ${uploader.name} 올림${isFile && video.size_bytes ? ` · ${fmtBytes(video.size_bytes)}` : ''}${video.kind === 'youtube' ? ' · 유튜브' : ''}
      </p>
      ${(video.player_ids || []).length ? html`<${PlayerTags} ids=${video.player_ids} players=${players} />` : null}
      ${video.memo ? html`<p class="video-view__memo">${video.memo}</p>` : null}
    </header>

    <div class="video-view__body">
      <section class="video-player" aria-label="영상">
        <div
          class="video-stage"
          style=${video.width && video.height
            ? `aspect-ratio:${video.width}/${video.height};max-width:calc(72dvh * ${(video.width / video.height).toFixed(4)})`
            : 'aspect-ratio:16/9'}
        >
          ${isFile
            ? video.file_removed_at
              ? html`<div class="video-stage__msg"><p>저장 공간을 비우려고 파일을 지운 영상이에요.</p><p class="muted small">시간 피드백 글은 아래에 남아 있어요.</p></div>`
              : urls[video.path]
                ? html`<${FilePlayer} src=${urls[video.path]} poster=${urls[video.poster_path]} ctrlRef=${ctrl} onTime=${setT} onDuration=${setDur} onPaused=${setPaused} />`
                : html`<div class="video-stage__msg"><p class="muted">영상 불러오는 중…</p></div>`
            : html`<${YoutubePlayer} videoId=${video.youtube_id} ctrlRef=${ctrl} onTime=${setT} onDuration=${setDur} onPaused=${setPaused} />`}
          ${rate !== 1 ? html`<span class="video-stage__rate">${rate}배속</span>` : null}
        </div>

        <${Timeline} t=${t} length=${length} notes=${list} onSeek=${seek} fine=${fine} />

        <div class="video-controls">
          <div class="video-controls__main">
            <button type="button" class="btn video-controls__btn" onClick=${() => step(-1)} aria-label=${isFile ? '한 장면 뒤로' : '0.5초 뒤로'}>
              <${Icon} name="stepBack" /> <span>${isFile ? '한 장면' : '0.5초'}</span>
            </button>
            <button type="button" class="btn btn--primary video-controls__play" onClick=${toggle} aria-label=${paused ? '재생' : '멈춤'}>
              <${Icon} name=${paused ? 'play' : 'pause'} /> <span>${paused ? '재생' : '멈춤'}</span>
            </button>
            <button type="button" class="btn video-controls__btn" onClick=${() => step(1)} aria-label=${isFile ? '한 장면 앞으로' : '0.5초 앞으로'}>
              <span>${isFile ? '한 장면' : '0.5초'}</span> <${Icon} name="stepFwd" />
            </button>
          </div>
          <div class="video-controls__rates" role="group" aria-label="재생 속도">
            ${RATES.map(
              (r) => html`<button type="button" key=${r} class=${cx('btn btn--sm', rate === r && 'is-on')} aria-pressed=${String(rate === r)} onClick=${() => pickRate(r)}>${r}배</button>`,
            )}
            ${isFile && ctrl.current?.fullscreen
              ? html`<button type="button" class="btn btn--sm btn--ghost" onClick=${() => ctrl.current?.fullscreen?.()} aria-label="크게 보기"><${Icon} name="expand" size=${16} /></button>`
              : null}
          </div>
        </div>
        <p class=${cx('muted small video-controls__hint', isFile && 'is-keys')}>
          ${isFile ? '키보드: 스페이스 재생·멈춤, ← → 한 장면.' : '유튜브 영상은 한 장면씩 넘기기가 정확하지 않아서 0.5초씩 움직여요.'}
        </p>
      </section>

      <${NotesPanel} video=${video} list=${list} t=${t} ctrl=${ctrl} players=${players} me=${me} admin=${admin} onJump=${jumpTo} fine=${fine} />
    </div>

    ${editing ? html`<${EditVideoSheet} video=${video} onClose=${() => setEditing(false)} />` : null}
  </div>`;
}

function Timeline({ t, length, notes, onSeek, fine }) {
  const max = Math.max(length, 0.1);
  return html`<div class="video-timeline">
    <span class="num video-timeline__now">${fmtClock(t, fine)}</span>
    <div class="video-timeline__track">
      <input
        type="range"
        min="0"
        max=${max}
        step="0.01"
        value=${Math.min(t, max)}
        aria-label="영상 시간"
        onInput=${(e) => onSeek(Number(e.currentTarget.value))}
      />
      <span class="video-timeline__marks" aria-hidden="true">
        ${length
          ? notes.map((n) => html`<span key=${n.id} class="video-timeline__mark" style=${`left:${Math.min(100, (n.at_sec / max) * 100)}%`}></span>`)
          : null}
      </span>
    </div>
    <span class="num muted video-timeline__end">${length ? fmtClock(length) : '--:--'}</span>
  </div>`;
}

function NotesPanel({ video, list, t, ctrl, players, me, admin, onJump, fine }) {
  const clock = (sec) => fmtClock(sec, fine);
  const authorOf = useAuthorOf();
  const [text, setText] = useState('');
  const [at, setAt] = useState(null);
  const [who, setWho] = useState('');
  const tagged = (video.player_ids || []).map((pid) => players.find((p) => p.id === pid)).filter(Boolean);
  const others = players.filter((p) => !p.deleted_at && !(video.player_ids || []).includes(p.id)).sort((a, b) => (a.number ?? 999) - (b.number ?? 999));
  const playerName = (pid) => {
    const p = players.find((x) => x.id === pid);
    return p ? `${p.number != null ? `${p.number}번 ` : ''}${p.name}` : null;
  };

  function grab() {
    const c = ctrl.current;
    if (!c) return;
    c.pause();
    setAt(c.time());
  }
  function submit(e) {
    e.preventDefault();
    const when = at ?? ctrl.current?.time() ?? t;
    if (addVideoNote(video.id, when, text, who || null)) {
      setText('');
      setAt(null);
      setWho('');
    }
  }

  return html`<section class="video-notes card" aria-labelledby="vnotes-title">
    <div class="video-notes__head">
      <h3 id="vnotes-title">시간 피드백 <span class="muted">${list.length}</span></h3>
      <span class="muted small">시간을 누르면 그 장면으로 가요</span>
    </div>
    ${list.length
      ? html`<ol class="video-notes__list">
          ${list.map((n) => {
            const near = Math.abs(n.at_sec - t) < 0.75;
            const info = authorOf(n.author_id);
            return html`<li key=${n.id} class=${cx('vnote', near && 'is-near')}>
              <button type="button" class="vnote__time num" onClick=${() => onJump(Number(n.at_sec))} aria-label=${`${clock(n.at_sec)} 장면으로 가기`}>${clock(n.at_sec)}</button>
              <div class="vnote__body">
                <div class="vnote__meta">
                  <${Author} info=${info} size=${22} />
                  ${n.player_id ? html`<span class="video-tag">${playerName(n.player_id)}</span>` : null}
                  <span class="muted small">${whenText(n.created_at)}${n._sync === 'pending' ? ' · 저장 중' : n._sync === 'failed' ? ' · 저장 실패' : ''}</span>
                </div>
                <p>${n.body}</p>
              </div>
              ${n.author_id === me || admin
                ? html`<button type="button" class="btn btn--ghost btn--sm btn--icon" aria-label="피드백 지우기" onClick=${() => window.confirm('이 피드백을 지울까요?') && deleteVideoNote(n.id)}>
                    <${Icon} name="trash" size=${15} />
                  </button>`
                : null}
            </li>`;
          })}
        </ol>`
      : html`<p class="muted small video-notes__empty">아직 피드백이 없어요. 영상을 멈추고 그 장면에 대한 말을 남겨 보세요.</p>`}

    <form class="vnote-form" onSubmit=${submit}>
      <div class="vnote-form__when">
        <span class="vnote__time num is-static">${clock(at ?? t)}</span>
        <span class="small muted">${at == null ? '지금 장면에 남겨요' : '이 장면에 남겨요'}</span>
        <button type="button" class="btn btn--ghost btn--sm" onClick=${grab}><${Icon} name="target" size=${15} /> 지금 시간으로</button>
      </div>
      <textarea
        class="input"
        rows="2"
        maxlength="300"
        placeholder=${`${clock(at ?? t)}에 피드백 남기기…`}
        value=${text}
        onFocus=${() => at == null && grab()}
        onInput=${(e) => setText(e.currentTarget.value)}
        onKeyDown=${(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit(e);
        }}
      ></textarea>
      <div class="vnote-form__row">
        <select class="select" value=${who} onChange=${(e) => setWho(e.currentTarget.value)} aria-label="누구에게 하는 말인지">
          <option value="">선수 태그 없음</option>
          ${tagged.length ? html`<optgroup label="영상에 나온 선수">${tagged.map((p) => html`<option value=${p.id}>${playerName(p.id)}</option>`)}</optgroup>` : null}
          <optgroup label="다른 선수">${others.map((p) => html`<option value=${p.id}>${playerName(p.id)}</option>`)}</optgroup>
        </select>
        <button type="submit" class="btn btn--accent" disabled=${!text.trim()}><${Icon} name="check" size=${16} /> 남기기</button>
      </div>
    </form>
  </section>`;
}
