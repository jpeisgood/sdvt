// 감독 락커와 영상 분석 저장 동작 (0004)
// - 영상 정보와 시간 피드백은 사진처럼 저장 대기열을 거친다(인터넷이 잠깐 끊겨도 기기에 보관했다가 다시 보냄).
// - 영상 파일은 대기열에 넣을 수 없어서(크기) 바로 올린다. 파일이 올라간 다음에 영상 정보를 대기열에 넣는다.
// - 지우기는 언제나 "삭제 표시"다. 감독님만, 이미 지운 영상의 파일을 완전히 비울 수 있다(저장 공간이 모자랄 때).
import { useEffect, useState } from 'preact/hooks';
import { backend, getState, setState, queueOp, toast, isAdmin, canRecord, refreshStorageUsed } from './store.js';
import { myId, softDelete } from './feed.js';
import { uuid, shrinkImage } from '../lib/util.js';
import { todayKST } from '../lib/dates.js';
import { shrinkVideo, makePoster, youtubeId } from '../lib/video.js';

const now = () => new Date().toISOString();
const clean = (v) => {
  const t = String(v ?? '').trim();
  return t ? t : null;
};

export function mediaReady() {
  const s = getState();
  if (s.mediaReady) return true;
  toast('아직 서버에 감독 락커·영상 표가 없어요. 감독님이 README 10단계를 먼저 해 주세요.', { kind: 'warn', ttl: 6000 });
  return false;
}

function addLocal(key, row) {
  setState((s) => ({ [key]: [...s[key], { ...row, _sync: 'pending', _mine: true }] }));
}
function patchLocal(key, id, patch) {
  setState((s) => ({ [key]: s[key].map((r) => (r.id === id ? { ...r, ...patch } : r)) }));
}

// ---------------------------------------------------------------------------
// 감독 락커
// ---------------------------------------------------------------------------
export const headCoach = (s = getState()) => s.staff.find((x) => x.role === 'head_coach' && !x.deleted_at) || null;

/**
 * 감독 락커 저장 (감독님만). 사진은 고른 경우에만 새로 올린다.
 * @param {{name:string, message:string}} form
 * @param {File|null} photoFile
 */
export async function saveCoach(form, photoFile = null) {
  if (!isAdmin()) throw Object.assign(new Error('감독 락커는 감독님만 고칠 수 있어요.'), { user: true });
  if (!mediaReady()) return null;
  const name = clean(form.name);
  if (!name) throw Object.assign(new Error('이름을 적어 주세요.'), { user: true });
  const message = clean(form.message);
  if (name.length > 20) throw Object.assign(new Error('이름은 20자까지 쓸 수 있어요.'), { user: true });
  if (message && message.length > 40) throw Object.assign(new Error('한마디는 40자까지 쓸 수 있어요.'), { user: true });

  const current = headCoach();
  let row = current
    ? { id: current.id, name, message }
    : { name, message, role: 'head_coach' };
  // 처음 저장이면 먼저 줄을 만들어 id를 받고, 그 id 폴더에 사진을 올린다
  let saved = current;
  if (!current) {
    saved = await backend.saveStaff(row);
    row = { id: saved.id, name, message };
  }
  if (photoFile) {
    const blob = await shrinkImage(photoFile, 900, 0.84);
    row.photo_path = await backend.uploadStaffPhoto(saved.id, blob);
  }
  saved = await backend.saveStaff(row);
  setState((s) => ({ staff: [...s.staff.filter((x) => x.id !== saved.id), saved] }));
  return saved;
}

// ---------------------------------------------------------------------------
// 영상
// ---------------------------------------------------------------------------
export const liveVideos = (videos) => videos.filter((v) => !v.deleted_at);
export const byVideoDate = (a, b) =>
  a.video_date < b.video_date ? 1 : a.video_date > b.video_date ? -1 : a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0;

function canUpload() {
  if (canRecord()) return true;
  toast('영상은 감독님과 기록 담당만 올릴 수 있어요.', { kind: 'warn' });
  return false;
}

/**
 * 짧은 영상 올리기: 기기 안에서 720p로 줄인 뒤 올린다.
 * @param {File} file
 * @param {{title:string, video_date?:string, player_ids?:string[], memo?:string}} meta
 * @param {(stage:'shrink'|'upload'|'save', ratio?:number)=>void} onStage
 * @param {AbortSignal} [signal]
 */
export async function uploadVideo(file, meta, onStage = () => {}, signal) {
  if (!mediaReady() || !canUpload()) return null;
  const s = getState();
  if (s.mode === 'live' && !navigator.onLine) {
    toast('영상은 인터넷이 연결됐을 때 올릴 수 있어요.', { kind: 'warn' });
    return null;
  }
  const title = clean(meta.title);
  if (!title) throw Object.assign(new Error('영상 제목을 적어 주세요.'), { user: true });

  onStage('shrink', 0);
  const out = await shrinkVideo(file, { onProgress: (r) => onStage('shrink', r), signal });
  if (out.blob.size > 50 * 1024 * 1024) {
    throw Object.assign(new Error('줄였는데도 50MB가 넘어요. 더 짧게 잘라서 올려 주세요.'), { user: true });
  }
  onStage('upload');
  const poster = await makePoster(out.blob);
  const me = myId();
  const id = uuid();
  const { path, poster_path } = await backend.uploadTeamVideo(me, id, out.blob, poster);
  onStage('save');
  const row = {
    id,
    kind: 'file',
    title: title.slice(0, 60),
    video_date: meta.video_date || todayKST(),
    memo: clean(meta.memo),
    player_ids: meta.player_ids || [],
    path,
    poster_path,
    youtube_id: null,
    duration_sec: out.duration,
    fps: out.fps,
    width: out.width,
    height: out.height,
    size_bytes: out.blob.size,
    uploaded_by: me,
  };
  addLocal('videos', { ...row, file_removed_at: null, created_at: now(), updated_at: now(), deleted_at: null, deleted_by: null });
  queueOp({ kind: 'feed.insert', key: 'videos', row });
  setTimeout(refreshStorageUsed, 1500);
  return { id, trimmed: out.trimmed, hasAudio: out.hasAudio, size: out.blob.size };
}

/** 유튜브 링크 붙이기 (긴 경기 영상) */
export function addYoutubeVideo(meta) {
  if (!mediaReady() || !canUpload()) return null;
  const yt = youtubeId(meta.url);
  if (!yt) throw Object.assign(new Error('유튜브 주소를 알아볼 수 없어요. 공유 버튼으로 복사한 주소를 붙여 주세요.'), { user: true });
  const title = clean(meta.title);
  if (!title) throw Object.assign(new Error('영상 제목을 적어 주세요.'), { user: true });
  const row = {
    id: uuid(),
    kind: 'youtube',
    title: title.slice(0, 60),
    video_date: meta.video_date || todayKST(),
    memo: clean(meta.memo),
    player_ids: meta.player_ids || [],
    path: null,
    poster_path: null,
    youtube_id: yt,
    duration_sec: null,
    fps: null,
    width: null,
    height: null,
    size_bytes: null,
    uploaded_by: myId(),
  };
  addLocal('videos', { ...row, file_removed_at: null, created_at: now(), updated_at: now(), deleted_at: null, deleted_by: null });
  queueOp({ kind: 'feed.insert', key: 'videos', row });
  return row.id;
}

/** 제목, 날짜, 선수, 메모 고치기 (올린 사람·감독님) */
export function updateVideo(id, patch) {
  if (!mediaReady()) return;
  const allowed = {};
  for (const k of ['title', 'video_date', 'player_ids', 'memo']) if (k in patch) allowed[k] = patch[k];
  if ('title' in allowed) {
    allowed.title = clean(allowed.title)?.slice(0, 60);
    if (!allowed.title) return;
  }
  if ('memo' in allowed) allowed.memo = clean(allowed.memo);
  patchLocal('videos', id, allowed);
  queueOp({ kind: 'feed.update', key: 'videos', id, patch: allowed });
}

export const deleteVideo = (id) => softDelete('videos', id, '영상을', mediaReady);

export function restoreVideo(id) {
  const back = { deleted_at: null, deleted_by: null };
  patchLocal('videos', id, back);
  queueOp({ kind: 'feed.update', key: 'videos', id, patch: back });
  toast('영상을 되살렸어요.');
}

/** 감독님만: 이미 지운 영상의 파일을 완전히 지워 저장 공간 비우기 (정보 줄과 피드백은 남음) */
export async function removeVideoFile(video) {
  if (!isAdmin() || !video?.deleted_at || video.kind !== 'file' || video.file_removed_at) return false;
  await backend.removeVideoFiles([video.path, video.poster_path]);
  const patch = { file_removed_at: now() };
  patchLocal('videos', video.id, patch);
  queueOp({ kind: 'feed.update', key: 'videos', id: video.id, patch });
  setTimeout(refreshStorageUsed, 1500);
  return true;
}

// ---------------------------------------------------------------------------
// 시간 피드백
// ---------------------------------------------------------------------------
export function addVideoNote(videoId, atSec, body, playerId = null) {
  if (!mediaReady()) return false;
  const text = clean(body);
  if (!text) return false;
  if (text.length > 300) {
    toast('피드백은 300자까지 쓸 수 있어요.', { kind: 'warn' });
    return false;
  }
  const row = {
    id: uuid(),
    video_id: videoId,
    author_id: myId(),
    at_sec: Math.max(0, Math.round(Number(atSec || 0) * 100) / 100),
    body: text,
    player_id: playerId || null,
  };
  addLocal('videoNotes', { ...row, created_at: now(), updated_at: now(), edited_at: null, deleted_at: null, deleted_by: null });
  queueOp({ kind: 'feed.insert', key: 'videoNotes', row });
  return true;
}

export const deleteVideoNote = (id) => softDelete('videoNotes', id, '피드백을', mediaReady);

// ---------------------------------------------------------------------------
// 비공개 저장소 주소 (2시간짜리 임시 주소, 1시간 반 동안 기억)
// ---------------------------------------------------------------------------
const urlCache = new Map();

export function useVideoUrls(paths) {
  const list = paths.filter(Boolean);
  const key = list.join('|');
  const fresh = (p) => {
    const hit = urlCache.get(p);
    return hit && hit.expires > Date.now() ? hit.url : null;
  };
  const [urls, setUrls] = useState(() => Object.fromEntries(list.map((p) => [p, fresh(p)]).filter(([, u]) => u)));
  useEffect(() => {
    let alive = true;
    const need = list.filter((p) => !fresh(p));
    if (!need.length) {
      setUrls(Object.fromEntries(list.map((p) => [p, fresh(p)])));
      return undefined;
    }
    backend.teamVideoUrls?.(need).then((got) => {
      const live = getState().mode === 'live';
      Object.entries(got || {}).forEach(([p, u]) => urlCache.set(p, { url: u, expires: live ? Date.now() + 90 * 60 * 1000 : Infinity }));
      if (alive) setUrls(Object.fromEntries(list.map((p) => [p, fresh(p)]).filter(([, u]) => u)));
    });
    return () => {
      alive = false;
    };
  }, [key]);
  return urls;
}
