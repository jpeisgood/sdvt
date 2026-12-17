// 피드백존(훈련일지·댓글)과 포토존(사진·앨범·좋아요·댓글) 저장 동작
// - 글과 사진 정보는 서브 기록처럼 저장 대기열을 거친다(인터넷이 끊겨도 기기에 잠시 보관했다가 다시 보냄).
// - 사진 파일은 대기열에 넣을 수 없어서(크기) 바로 올린다. 파일이 올라간 다음에 사진 정보를 대기열에 넣는다.
// - 지우기는 언제나 "삭제 표시"다. 좋아요 취소만 실제로 지운다.
import { useEffect, useState } from 'preact/hooks';
import { backend, getState, setState, queueOp, toast, isAdmin, useStore } from './store.js';
import { uuid, shrinkImage } from '../lib/util.js';
import { todayKST, toKSTDate } from '../lib/dates.js';

const MAX_PHOTO_BYTES = 2 * 1024 * 1024;

export const myId = (s = getState()) => s.auth.profile?.id || s.auth.userId || null;

function needReady() {
  const s = getState();
  if (s.feedReady) return true;
  toast('아직 서버에 피드백존·포토존 표가 없어요. 감독님이 README 9단계를 먼저 해 주세요.', { kind: 'warn', ttl: 6000 });
  return false;
}

function addLocal(key, row) {
  setState((s) => ({ [key]: [...s[key], { ...row, _sync: 'pending', _mine: true }] }));
}

function patchLocal(key, id, patch) {
  setState((s) => ({ [key]: s[key].map((r) => (r.id === id ? { ...r, ...patch } : r)) }));
}

const now = () => new Date().toISOString();
const clean = (v) => {
  const t = String(v ?? '').trim();
  return t ? t : null;
};

// ---------------------------------------------------------------------------
// 사람 이름
// ---------------------------------------------------------------------------
/** 글쓴이 표시: 연결된 선수가 있으면 등번호와 이름, 없으면 계정 이름 */
export function useAuthorOf() {
  const { people, players } = useStore((s) => ({ people: s.people, players: s.players }));
  const byId = new Map(people.map((p) => [p.id, p]));
  const playerById = new Map(players.map((p) => [p.id, p]));
  return (userId) => {
    const person = byId.get(userId);
    const player = person?.player_id ? playerById.get(person.player_id) : null;
    return {
      name: player?.name || person?.display_name || '팀원',
      number: player?.number ?? null,
      player,
      coach: person?.role === 'admin',
    };
  };
}

// ---------------------------------------------------------------------------
// 훈련일지
// ---------------------------------------------------------------------------
export function saveLog(form, existing = null) {
  if (!needReady()) return null;
  const fields = {
    practice_date: form.practice_date || todayKST(),
    good: clean(form.good),
    improve: clean(form.improve),
    next_goal: clean(form.next_goal),
    note: clean(form.note),
  };
  if (!fields.good && !fields.improve && !fields.next_goal && !fields.note) {
    toast('한 칸 이상 적어 주세요.', { kind: 'warn' });
    return null;
  }
  if (existing) {
    patchLocal('logs', existing.id, { ...fields, edited_at: now() });
    queueOp({ kind: 'feed.update', key: 'logs', id: existing.id, patch: fields });
    toast('일지를 고쳤어요.');
    return existing.id;
  }
  const row = { id: uuid(), author_id: myId(), ...fields };
  addLocal('logs', { ...row, created_at: now(), updated_at: now(), edited_at: null, deleted_at: null, deleted_by: null });
  queueOp({ kind: 'feed.insert', key: 'logs', row });
  toast('일지를 올렸어요.');
  return row.id;
}

export function softDelete(key, id, label, ready = needReady) {
  if (!ready()) return;
  const patch = { deleted_at: now(), deleted_by: myId() };
  patchLocal(key, id, patch);
  queueOp({ kind: 'feed.update', key, id, patch });
  toast(`${label} 지웠어요.`, {
    action: {
      label: '되돌리기',
      run: () => {
        const back = { deleted_at: null, deleted_by: null };
        patchLocal(key, id, back);
        queueOp({ kind: 'feed.update', key, id, patch: back });
      },
    },
    ttl: 6000,
  });
}

export const deleteLog = (id) => softDelete('logs', id, '일지를');

// ---------------------------------------------------------------------------
// 댓글
// ---------------------------------------------------------------------------
export function addComment(target, body) {
  if (!needReady()) return false;
  const text = clean(body);
  if (!text) return false;
  if (text.length > 500) {
    toast('댓글은 500자까지 쓸 수 있어요.', { kind: 'warn' });
    return false;
  }
  const row = { id: uuid(), log_id: target.log_id || null, photo_id: target.photo_id || null, author_id: myId(), body: text };
  addLocal('comments', { ...row, created_at: now(), updated_at: now(), edited_at: null, deleted_at: null, deleted_by: null });
  queueOp({ kind: 'feed.insert', key: 'comments', row });
  return true;
}

export const deleteComment = (id) => softDelete('comments', id, '댓글을');

// ---------------------------------------------------------------------------
// 앨범
// ---------------------------------------------------------------------------
export function createAlbum(title, albumDate = null) {
  if (!needReady()) return null;
  const t = clean(title);
  if (!t) {
    toast('앨범 이름을 적어 주세요.', { kind: 'warn' });
    return null;
  }
  const row = { id: uuid(), title: t.slice(0, 40), album_date: albumDate || null, created_by: myId() };
  addLocal('albums', { ...row, created_at: now(), updated_at: now(), deleted_at: null, deleted_by: null });
  queueOp({ kind: 'feed.insert', key: 'albums', row });
  return row.id;
}

export function renameAlbum(id, title) {
  const t = clean(title);
  if (!t || !needReady()) return;
  patchLocal('albums', id, { title: t.slice(0, 40) });
  queueOp({ kind: 'feed.update', key: 'albums', id, patch: { title: t.slice(0, 40) } });
}

export const deleteAlbum = (id) => softDelete('albums', id, '앨범을');

// ---------------------------------------------------------------------------
// 사진
// ---------------------------------------------------------------------------
async function measure(blob) {
  try {
    const bmp = await createImageBitmap(blob);
    const size = { width: bmp.width, height: bmp.height };
    bmp.close?.();
    return size;
  } catch {
    return { width: null, height: null };
  }
}

/** 파일의 날짜 (찍은 날을 알 수 없으면 파일 날짜, 그것도 없으면 오늘) */
export function fileDate(file) {
  return file?.lastModified ? toKSTDate(new Date(file.lastModified)) : todayKST();
}

/**
 * 사진 여러 장 올리기
 * @param {File[]} files
 * @param {{taken_date?:string|null, album_id?:string|null, caption?:string, player_ids?:string[]}} meta
 * @param {(done:number, total:number)=>void} onProgress
 */
export async function uploadPhotos(files, meta, onProgress = () => {}) {
  if (!needReady()) return { ok: 0, failed: files.length };
  const s = getState();
  if (s.mode === 'live' && !navigator.onLine) {
    toast('사진은 인터넷이 연결됐을 때 올릴 수 있어요.', { kind: 'warn' });
    return { ok: 0, failed: files.length };
  }
  const me = myId();
  let ok = 0;
  let failed = 0;
  for (let i = 0; i < files.length; i += 1) {
    const file = files[i];
    onProgress(i, files.length);
    try {
      let blob = await shrinkImage(file, 1600, 0.82);
      if (blob.size > MAX_PHOTO_BYTES) blob = await shrinkImage(file, 1280, 0.72);
      if (blob.size > MAX_PHOTO_BYTES) throw new Error('사진이 너무 커요.');
      const { width, height } = await measure(blob);
      const id = uuid();
      const path = await backend.uploadTeamPhoto(me, id, blob);
      const row = {
        id,
        path,
        width,
        height,
        size_bytes: blob.size,
        taken_date: meta.taken_date || fileDate(file),
        album_id: meta.album_id || null,
        caption: clean(meta.caption),
        player_ids: meta.player_ids || [],
        uploaded_by: me,
      };
      addLocal('photos', { ...row, starred: false, starred_at: null, created_at: now(), updated_at: now(), deleted_at: null, deleted_by: null });
      queueOp({ kind: 'feed.insert', key: 'photos', row });
      ok += 1;
    } catch (err) {
      failed += 1;
      toast(err.user ? err.message : '사진 한 장을 올리지 못했어요.', { kind: 'error', ttl: 6000 });
    }
  }
  onProgress(files.length, files.length);
  return { ok, failed };
}

/** 설명, 날짜, 앨범, 선수 태그 고치기 (올린 사람·감독님) */
export function updatePhoto(id, patch) {
  if (!needReady()) return;
  const allowed = {};
  for (const k of ['taken_date', 'album_id', 'caption', 'player_ids']) if (k in patch) allowed[k] = patch[k];
  if ('caption' in allowed) allowed.caption = clean(allowed.caption);
  patchLocal('photos', id, allowed);
  queueOp({ kind: 'feed.update', key: 'photos', id, patch: allowed });
}

/** ⭐ 홈 슬라이드 (감독님만) */
export function setPhotoStar(id, on) {
  if (!isAdmin()) {
    toast('⭐ 표시는 감독님만 할 수 있어요.', { kind: 'warn' });
    return;
  }
  if (!needReady()) return;
  const patch = { starred: on, starred_at: on ? now() : null };
  patchLocal('photos', id, patch);
  queueOp({ kind: 'feed.update', key: 'photos', id, patch });
  toast(on ? '홈 슬라이드에 넣었어요.' : '홈 슬라이드에서 뺐어요.');
}

export const deletePhoto = (id) => softDelete('photos', id, '사진을');

export function toggleLike(photoId) {
  if (!needReady()) return;
  const me = myId();
  const has = getState().likes.some((l) => l.photo_id === photoId && l.user_id === me);
  if (has) {
    setState((s) => ({ likes: s.likes.filter((l) => !(l.photo_id === photoId && l.user_id === me)) }));
    queueOp({ kind: 'like.remove', photo_id: photoId, user_id: me });
  } else {
    const row = { photo_id: photoId, user_id: me };
    setState((s) => ({ likes: [...s.likes, { ...row, created_at: now() }] }));
    queueOp({ kind: 'like.add', row });
  }
}

// ---------------------------------------------------------------------------
// 사진 주소 (비공개 저장소의 임시 주소)
// ---------------------------------------------------------------------------
const urlCache = new Map();

/** 경로 목록 → { 경로: 주소 }. 한 번 받은 주소는 기억해 둔다. */
export function usePhotoUrls(paths) {
  const key = paths.join('|');
  const [urls, setUrls] = useState(() => Object.fromEntries(paths.filter((p) => urlCache.has(p)).map((p) => [p, urlCache.get(p)])));
  useEffect(() => {
    let alive = true;
    const need = paths.filter((p) => !urlCache.has(p));
    if (!need.length) {
      setUrls(Object.fromEntries(paths.map((p) => [p, urlCache.get(p)])));
      return undefined;
    }
    backend.teamPhotoUrls?.(need).then((got) => {
      Object.entries(got || {}).forEach(([p, u]) => urlCache.set(p, u));
      // 실제 서버 주소는 1시간이면 끝나므로 50분 뒤에 다시 받게 한다
      if (getState().mode === 'live') setTimeout(() => Object.keys(got || {}).forEach((p) => urlCache.delete(p)), 50 * 60 * 1000);
      if (alive) setUrls(Object.fromEntries(paths.filter((p) => urlCache.has(p)).map((p) => [p, urlCache.get(p)])));
    });
    return () => {
      alive = false;
    };
  }, [key]);
  return urls;
}

export const livePhotos = (photos) => photos.filter((p) => !p.deleted_at);
export const byPhotoDate = (a, b) =>
  a.taken_date < b.taken_date ? 1 : a.taken_date > b.taken_date ? -1 : a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0;
