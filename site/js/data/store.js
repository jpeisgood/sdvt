// 앱 전체 상태와 저장 동작
//
// 저장 흐름 (예전 사이트에서 기록이 사라진 문제를 막는 핵심)
//   1. 기록하면 화면에 바로 보이고 "저장 대기"로 표시된다.
//   2. 저장 대기열(outbox)에 한 줄씩 넣고, 서버가 "저장됨"이라고 답해야 대기열에서 뺀다.
//   3. 인터넷이 끊기면 대기열은 이 기기에 잠시 보관했다가 다시 연결되면 자동으로 보낸다.
//      (기기 보관은 대기열에만 쓴다. 진짜 기록은 언제나 서버에 있다.)
//   4. 서버에 보내는 것은 항상 "기록 1줄 추가" 또는 "삭제 표시"뿐이다. 목록을 통째로 덮어쓰지 않는다.
import { useEffect, useReducer, useRef } from 'preact/hooks';
import { isLiveConfigured } from '../config.js';
import { createDemoBackend } from './demo.js';
import { createSupabaseBackend } from './supabase.js';
import { uuid } from '../lib/util.js';
import { toKSTDate } from '../lib/dates.js';

export const backend = isLiveConfigured() ? createSupabaseBackend() : createDemoBackend();

let state = {
  mode: backend.mode, // 'demo' | 'live'
  boot: 'loading', // 'loading' | 'ready' | 'error'
  bootError: null,
  auth: { status: 'unknown', userId: null, profile: null },
  demoRole: 'admin',
  demo: { dataset: null, hasRoster: false }, // 미리보기 자료: 'roster'(우리 팀 명단) | 'sample'(샘플 기록)
  players: [],
  attendance: [],
  serves: [],
  matches: [], // 친선경기
  plays: [], // 키보드 코드 기록 (연습 + 경기)
  scoutReady: true, // Supabase에 경기·플레이 표가 있는지 (0002 설치 전이면 false)
  // 피드백존·포토존 (0003)
  logs: [], // 훈련일지
  comments: [], // 일지·사진 댓글
  albums: [],
  photos: [],
  likes: [],
  people: [], // 팀원 이름 (id, display_name, player_id, role)
  feedReady: true, // 0003 설치 전이면 false
  feedLoaded: false,
  // 감독 락커·영상 분석 (0004)
  staff: [], // 감독 락커 (사진, 이름, 한마디)
  videos: [],
  videoNotes: [], // 영상 시간 피드백
  mediaReady: true, // 0004 설치 전이면 false
  storageUsed: null, // 저장 공간 쓴 양 (바이트)
  sync: { pending: 0, failed: 0, lastError: null },
  online: navigator.onLine,
  realtime: 'off',
  toasts: [],
};

const listeners = new Set();

export const getState = () => state;

export function setState(patch) {
  const next = typeof patch === 'function' ? patch(state) : patch;
  state = { ...state, ...next };
  listeners.forEach((fn) => fn());
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function shallowEqual(a, b) {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  return ka.every((k) => Object.is(a[k], b[k]));
}

/** 컴포넌트에서 상태 일부를 구독 */
export function useStore(selector) {
  const [, force] = useReducer((x) => x + 1, 0);
  const selRef = useRef(selector);
  selRef.current = selector;
  const value = selector(state);
  const valRef = useRef(value);
  valRef.current = value;
  useEffect(() => {
    const check = () => {
      const next = selRef.current(state);
      if (!shallowEqual(next, valRef.current)) force();
    };
    const off = subscribe(check);
    check(); // 화면을 그린 뒤 구독하기 전에 바뀐 것이 있으면 반영
    return off;
  }, []);
  return value;
}

// ---------------------------------------------------------------------------
// 권한
// ---------------------------------------------------------------------------
export function roleOf(s = state) {
  return s.mode === 'demo' ? s.demoRole : s.auth.profile?.role || null;
}
export const canRecord = (s = state) => ['admin', 'recorder'].includes(roleOf(s));
export const isAdmin = (s = state) => roleOf(s) === 'admin';

// ---------------------------------------------------------------------------
// 알림
// ---------------------------------------------------------------------------
let toastSeq = 0;
export function toast(text, { kind = 'ok', ttl = 2600, action = null } = {}) {
  const id = ++toastSeq;
  setState((s) => ({ toasts: [...s.toasts.slice(-2), { id, text, kind, action }] }));
  if (ttl) setTimeout(() => dismissToast(id), ttl);
  return id;
}
export function dismissToast(id) {
  setState((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
}

// ---------------------------------------------------------------------------
// 저장 대기열
// ---------------------------------------------------------------------------
const outbox = {
  key: null,
  ops: [],
  flushing: false,
  timer: null,
  delay: 0,

  attach(userId) {
    this.key = backend.mode === 'live' && userId ? `sdvt.outbox.v1.${userId}` : null;
    this.ops = this.read();
    // 이전에 "보내는 중"이던 작업은 다시 보낼 대상으로 되돌린다 (id가 같아 중복 저장되지 않음)
    this.ops.forEach((o) => {
      if (o.status === 'sending') o.status = 'pending';
    });
    this.publish();
  },

  detach() {
    clearTimeout(this.timer);
    this.key = null;
    this.ops = [];
    this.publish();
  },

  read() {
    if (!this.key) return [];
    try {
      const raw = localStorage.getItem(this.key);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  },

  write() {
    if (!this.key) return;
    try {
      localStorage.setItem(this.key, JSON.stringify(this.ops));
    } catch {
      toast('이 기기에 임시 보관을 못 했어요. 인터넷을 끊지 말고 저장이 끝날 때까지 기다려 주세요.', { kind: 'warn', ttl: 6000 });
    }
  },

  publish() {
    const pending = this.ops.filter((o) => o.status !== 'failed').length;
    const failed = this.ops.filter((o) => o.status === 'failed');
    setState({ sync: { pending, failed: failed.length, lastError: failed[0]?.lastError || null } });
  },

  push(op) {
    this.ops.push({ opId: uuid(), status: 'pending', tries: 0, createdAt: Date.now(), ...op });
    this.write();
    this.publish();
    this.flush();
  },

  remove(opId) {
    this.ops = this.ops.filter((o) => o.opId !== opId);
    this.write();
    this.publish();
  },

  async flush() {
    if (this.flushing) return;
    this.flushing = true;
    clearTimeout(this.timer);
    try {
      for (;;) {
        const op = this.ops.find((o) => o.status === 'pending');
        if (!op) break;
        if (backend.mode === 'live' && !navigator.onLine) break;
        op.status = 'sending';
        op.tries += 1;
        this.write();
        try {
          await backend.exec(op);
          this.ops = this.ops.filter((o) => o.opId !== op.opId);
          this.write();
          this.delay = 0;
          onOpSaved(op);
          this.publish();
        } catch (err) {
          op.lastError = err.hint || err.message || '저장 실패';
          if (err.auth && backend.client) {
            await backend.client.auth.refreshSession().catch(() => {});
          }
          // 분류되지 않은 오류(예: 네트워크 예외)는 잠시 후 다시 시도한다
          const transient = err.transient !== undefined ? err.transient : true;
          if (transient) {
            op.status = 'pending';
            this.write();
            this.publish();
            this.retryLater();
            break;
          }
          op.status = 'failed';
          this.write();
          this.publish();
          onOpFailed(op);
        }
      }
    } finally {
      this.flushing = false;
    }
  },

  retryLater() {
    clearTimeout(this.timer);
    this.delay = Math.min(60000, this.delay ? this.delay * 2 : 2000);
    this.timer = setTimeout(() => this.flush(), this.delay);
  },

  retryFailed() {
    this.ops.forEach((o) => {
      if (o.status === 'failed') o.status = 'pending';
    });
    this.delay = 0;
    this.write();
    this.publish();
    this.flush();
  },
};

export const retryFailedSaves = () => outbox.retryFailed();
/** 다른 모듈(피드백존·포토존)에서 저장 대기열에 작업 넣기 */
export const queueOp = (op) => outbox.push(op);
export const pendingOps = () => outbox.ops.map((o) => ({ ...o }));

function markServe(id, patch) {
  setState((s) => ({ serves: s.serves.map((r) => (r.id === id ? { ...r, ...patch } : r)) }));
}

function markPlay(id, patch) {
  setState((s) => ({ plays: s.plays.map((r) => (r.id === id ? { ...r, ...patch } : r)) }));
}

function markMatch(id, patch) {
  setState((s) => ({ matches: s.matches.map((m) => (m.id === id ? { ...m, ...patch } : m)) }));
}

function markFeed(key, id, patch) {
  if (!FEED_KEYS.includes(key)) return;
  setState((s) => ({ [key]: s[key].map((r) => (r.id === id ? { ...r, ...patch } : r)) }));
}

function onOpSaved(op) {
  if (op.kind === 'serve.insert') markServe(op.row.id, { _sync: 'saved' });
  if (op.kind === 'play.insert') markPlay(op.row.id, { _sync: 'saved' });
  if (op.kind === 'match.insert') markMatch(op.row.id, { _sync: 'saved' });
  if (op.kind === 'feed.insert') markFeed(op.key, op.row.id, { _sync: 'saved' });
  if (op.kind === 'attendance.upsert') {
    const keys = new Set(op.rows.map((r) => `${r.practice_date}|${r.player_id}`));
    setState((s) => ({
      attendance: s.attendance.map((a) => (keys.has(`${a.practice_date}|${a.player_id}`) ? { ...a, _sync: 'saved' } : a)),
    }));
  }
}

function onOpFailed(op) {
  if (op.kind === 'serve.insert') markServe(op.row.id, { _sync: 'failed' });
  if (op.kind === 'play.insert') markPlay(op.row.id, { _sync: 'failed' });
  if (op.kind === 'match.insert') markMatch(op.row.id, { _sync: 'failed' });
  if (op.kind === 'feed.insert') markFeed(op.key, op.row.id, { _sync: 'failed' });
  toast(`저장하지 못한 기록이 있어요: ${op.lastError}`, {
    kind: 'error',
    ttl: 8000,
    action: { label: '다시 시도', run: retryFailedSaves },
  });
}

// ---------------------------------------------------------------------------
// 서버 데이터와 대기열 합치기
// ---------------------------------------------------------------------------
const byOccurred = (a, b) => (a.occurred_at < b.occurred_at ? -1 : a.occurred_at > b.occurred_at ? 1 : 0);
const byPlayerOrder = (a, b) => (a.number ?? 999) - (b.number ?? 999) || a.name.localeCompare(b.name, 'ko');

/** 아직 서버에 반영되지 않은 삭제/복구를 목록 위에 다시 적용 */
function applyPendingServeOps(map) {
  for (const op of outbox.ops) {
    const r = map.get(op.id);
    if (!r) continue;
    if (op.kind === 'serve.softDelete') map.set(op.id, { ...r, deleted_at: op.at, deleted_by: op.by });
    if (op.kind === 'serve.restore') map.set(op.id, { ...r, deleted_at: null, deleted_by: null });
  }
  return map;
}

function mergeServes(serverRows) {
  const map = new Map(serverRows.map((r) => [r.id, { ...r, _sync: 'saved' }]));
  // 이 기기에서 기록했지만 아직 서버에 없는 것 (대기열에 남아 있던 것)
  for (const op of outbox.ops) {
    if (op.kind === 'serve.insert' && !map.has(op.row.id)) {
      map.set(op.row.id, {
        ...op.row,
        deleted_at: null,
        deleted_by: null,
        _sync: op.status === 'failed' ? 'failed' : 'pending',
        _mine: true,
      });
    }
  }
  return [...applyPendingServeOps(map).values()].sort(byOccurred);
}

/** 아직 서버에 반영되지 않은 플레이 삭제/복구를 목록 위에 다시 적용 */
function applyPendingPlayOps(map) {
  for (const op of outbox.ops) {
    const r = map.get(op.id);
    if (!r) continue;
    if (op.kind === 'play.softDelete') map.set(op.id, { ...r, deleted_at: op.at, deleted_by: op.by });
    if (op.kind === 'play.restore') map.set(op.id, { ...r, deleted_at: null, deleted_by: null });
  }
  return map;
}

function mergePlays(serverRows) {
  const map = new Map(serverRows.map((r) => [r.id, { ...r, _sync: 'saved' }]));
  for (const op of outbox.ops) {
    if (op.kind === 'play.insert' && !map.has(op.row.id)) {
      map.set(op.row.id, {
        ...op.row,
        deleted_at: null,
        deleted_by: null,
        _sync: op.status === 'failed' ? 'failed' : 'pending',
        _mine: true,
      });
    }
  }
  return [...applyPendingPlayOps(map).values()].sort(byOccurred);
}

const byMatchDate = (a, b) => (a.match_date < b.match_date ? 1 : a.match_date > b.match_date ? -1 : a.created_at < b.created_at ? 1 : -1);

function mergeMatches(serverRows) {
  const map = new Map(serverRows.map((m) => [m.id, { ...m, _sync: 'saved' }]));
  for (const op of outbox.ops) {
    if (op.kind === 'match.insert' && !map.has(op.row.id)) {
      map.set(op.row.id, { ...op.row, _sync: op.status === 'failed' ? 'failed' : 'pending', _mine: true });
    }
    if (op.kind === 'match.update' && map.has(op.id)) map.set(op.id, { ...map.get(op.id), ...op.patch });
  }
  return [...map.values()].sort(byMatchDate);
}

// 피드백존·포토존: 표 이름 ↔ 상태 이름
export const FEED_TABLES = {
  training_logs: 'logs',
  comments: 'comments',
  photo_albums: 'albums',
  photos: 'photos',
  videos: 'videos',
  video_notes: 'videoNotes',
};
const FEED_KEYS = Object.values(FEED_TABLES);
const likeKey = (l) => `${l.photo_id}|${l.user_id}`;
const byCreated = (a, b) => (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0);

/** 서버에서 받은 피드 + 아직 저장 중인 작업(새 글, 고친 내용, 좋아요) */
function mergeFeed(data) {
  const next = {};
  for (const key of FEED_KEYS) {
    const map = new Map((data[key] || []).map((r) => [r.id, { ...r, _sync: 'saved' }]));
    for (const op of outbox.ops) {
      if (op.key !== key) continue;
      if (op.kind === 'feed.insert' && !map.has(op.row.id)) {
        map.set(op.row.id, { ...op.row, _sync: op.status === 'failed' ? 'failed' : 'pending', _mine: true });
      }
      if (op.kind === 'feed.update' && map.has(op.id)) map.set(op.id, { ...map.get(op.id), ...op.patch });
    }
    next[key] = [...map.values()].sort(byCreated);
  }
  const likes = new Map((data.likes || []).map((l) => [likeKey(l), l]));
  for (const op of outbox.ops) {
    if (op.kind === 'like.add') likes.set(likeKey(op.row), op.row);
    if (op.kind === 'like.remove') likes.delete(likeKey(op));
  }
  next.likes = [...likes.values()];
  return next;
}

/** 피드백존·포토존·감독 락커·영상 자료 받기 (표가 아직 없으면 feedReady / mediaReady: false) */
export async function loadFeed() {
  if (!backend.fetchFeed) return;
  try {
    const dataset = state.demo?.dataset;
    const [data, media] = await Promise.all([
      backend.fetchFeed({ dataset }),
      backend.fetchMedia ? backend.fetchMedia({ dataset }).catch(() => null) : null,
    ]);
    const m = media || { ready: false, staff: [], videos: [], videoNotes: [] };
    setState({
      ...mergeFeed({ ...data, videos: m.videos, videoNotes: m.videoNotes }),
      people: data.people || [],
      staff: m.staff || [],
      feedReady: data.ready !== false,
      mediaReady: media ? media.ready !== false : state.mediaReady,
      feedLoaded: true,
    });
  } catch {
    setState({ feedLoaded: true });
  }
}

/** 저장 공간 쓴 양 다시 받기 */
export async function refreshStorageUsed() {
  if (!backend.storageUsed) return;
  const used = await backend.storageUsed().catch(() => null);
  setState({ storageUsed: used });
}

function onStaffChange(type, row, old) {
  const r = type === 'DELETE' ? old : row;
  if (!r?.id) return;
  setState((s) => ({ staff: type === 'DELETE' ? s.staff.filter((x) => x.id !== r.id) : upsertBy(s.staff, row, (x) => x.id) }));
}

function onFeedChange(table, type, row, old) {
  if (table === 'photo_likes') {
    const r = type === 'DELETE' ? old : row;
    if (!r?.photo_id || !r?.user_id) return;
    setState((s) => {
      const rest = s.likes.filter((l) => likeKey(l) !== likeKey(r));
      return { likes: type === 'DELETE' ? rest : [...rest, r] };
    });
    return;
  }
  const key = FEED_TABLES[table];
  if (!key || !row?.id) return;
  setState((s) => {
    const list = upsertBy(s[key], { ...row, _sync: 'saved' }, (x) => x.id).sort(byCreated);
    // 이 기기에서 아직 보내는 중인 수정이 있으면 그 내용이 이긴다
    const pending = outbox.ops.filter((o) => o.kind === 'feed.update' && o.key === key && o.id === row.id);
    if (!pending.length) return { [key]: list };
    return { [key]: list.map((x) => (x.id === row.id ? pending.reduce((acc, o) => ({ ...acc, ...o.patch }), x) : x)) };
  });
}

function mergeAttendance(serverRows) {
  const map = new Map(serverRows.map((a) => [`${a.practice_date}|${a.player_id}`, { ...a, _sync: 'saved' }]));
  for (const op of outbox.ops) {
    if (op.kind !== 'attendance.upsert') continue;
    for (const r of op.rows) map.set(`${r.practice_date}|${r.player_id}`, { ...r, _sync: 'pending' });
  }
  return [...map.values()];
}

// ---------------------------------------------------------------------------
// 시작, 로그인
// ---------------------------------------------------------------------------
let stopRealtime = null;

export async function boot() {
  if (backend.mode === 'demo') {
    try {
      outbox.attach(null);
      await loadDemo();
      setState({
        auth: { status: 'signedIn', userId: 'demo-admin', profile: backend.demoProfile(state.demoRole) },
        boot: 'ready',
      });
    } catch (err) {
      setState({ boot: 'error', bootError: err.message });
    }
    return;
  }

  backend.onAuthChange((event) => {
    if (event === 'SIGNED_OUT') resetSession();
  });

  try {
    const session = await backend.getSession();
    if (session) await startSession(session);
    else setState({ auth: { status: 'signedOut', userId: null, profile: null }, boot: 'ready' });
  } catch (err) {
    if (err.user) {
      setState({ auth: { status: 'signedOut', userId: null, profile: null }, boot: 'ready' });
      toast(err.message, { kind: 'error', ttl: 8000 });
    } else {
      setState({ boot: 'error', bootError: err.message });
    }
  }
}

async function startSession(session) {
  const userId = session.user.id;
  setState({ auth: { status: 'loading', userId, profile: null } });
  const profile = await backend.fetchProfile(userId);
  if (!profile) {
    await backend.signOut();
    throw Object.assign(new Error('팀원 정보가 없어요. 초대코드로 다시 가입해 주세요.'), { user: true });
  }
  if (!profile.active) {
    await backend.signOut();
    throw Object.assign(new Error('사용이 중지된 계정이에요. 감독님께 문의해 주세요.'), { user: true });
  }
  outbox.attach(userId);
  const data = await backend.loadAll();
  setState({
    players: data.players.sort(byPlayerOrder),
    attendance: mergeAttendance(data.attendance),
    serves: mergeServes(data.serves),
    matches: mergeMatches(data.matches || []),
    plays: mergePlays(data.plays || []),
    scoutReady: data.scoutReady !== false,
    auth: { status: 'signedIn', userId, profile },
    boot: 'ready',
  });
  startLive();
  outbox.flush();
  loadFeed();
}

function resetSession() {
  stopRealtime?.();
  stopRealtime = null;
  outbox.detach();
  setState({
    auth: { status: 'signedOut', userId: null, profile: null },
    players: [],
    attendance: [],
    serves: [],
    matches: [],
    plays: [],
    logs: [],
    comments: [],
    albums: [],
    photos: [],
    likes: [],
    people: [],
    staff: [],
    videos: [],
    videoNotes: [],
    storageUsed: null,
    feedLoaded: false,
    realtime: 'off',
  });
}

export async function signIn(form) {
  const session = await backend.signIn(form);
  await startSession(session);
}

export async function signUp(form) {
  const session = await backend.signUp(form);
  await startSession(session);
}

export async function signOut() {
  if (backend.mode === 'demo') return;
  if (outbox.ops.length) {
    const ok = window.confirm(`아직 서버에 저장되지 않은 기록이 ${outbox.ops.length}건 있어요. 로그아웃하면 이 기록은 사라져요. 그래도 로그아웃할까요?`);
    if (!ok) return;
    try {
      localStorage.removeItem(outbox.key);
    } catch {
      // 무시
    }
  }
  await backend.signOut();
  resetSession();
}

export function setDemoRole(role) {
  if (backend.mode !== 'demo') return;
  setState({ demoRole: role, auth: { ...state.auth, profile: backend.demoProfile(role) } });
}

async function loadDemo(dataset) {
  const data = await backend.loadAll({ dataset });
  setState({
    demo: { dataset: data.dataset, hasRoster: data.hasRoster },
    players: data.players.sort(byPlayerOrder),
    attendance: data.attendance.map((a) => ({ ...a, _sync: 'saved' })),
    serves: data.serves.map((r) => ({ ...r, _sync: 'saved' })),
    matches: (data.matches || []).map((m) => ({ ...m, _sync: 'saved' })).sort(byMatchDate),
    plays: (data.plays || []).map((r) => ({ ...r, _sync: 'saved' })).sort(byOccurred),
  });
  await loadFeed();
}

/** 미리보기 자료 바꾸기: 우리 팀 명단(기록 없음) ↔ 샘플 기록 */
export async function setDemoDataset(dataset) {
  if (backend.mode !== 'demo' || state.demo.dataset === dataset) return;
  await loadDemo(dataset);
  toast(dataset === 'roster' ? '우리 팀 명단으로 바꿨어요. 기록은 비어 있어요.' : '샘플 기록으로 바꿨어요. 가짜 이름과 기록이에요.');
}

// ---------------------------------------------------------------------------
// 실시간 반영과 다시 맞추기
// ---------------------------------------------------------------------------
function upsertBy(list, row, keyFn) {
  const k = keyFn(row);
  const i = list.findIndex((x) => keyFn(x) === k);
  if (i === -1) return [...list, row];
  const copy = list.slice();
  copy[i] = { ...copy[i], ...row };
  return copy;
}

function startLive() {
  ensureWindowListeners();
  if (stopRealtime) return;
  stopRealtime = backend.subscribe({
    onServe(type, row) {
      if (!row?.id) return;
      setState((s) => {
        const exists = s.serves.some((r) => r.id === row.id);
        let serves;
        if (type === 'INSERT' && !exists) serves = [...s.serves, { ...row, _sync: 'saved' }].sort(byOccurred);
        else serves = s.serves.map((r) => (r.id === row.id ? { ...r, ...row, _sync: 'saved' } : r));
        if (!outbox.ops.some((o) => o.id === row.id)) return { serves };
        return { serves: [...applyPendingServeOps(new Map(serves.map((r) => [r.id, r]))).values()] };
      });
    },
    onAttendance(type, row) {
      if (!row?.player_id) return;
      setState((s) => ({ attendance: upsertBy(s.attendance, { ...row, _sync: 'saved' }, (a) => `${a.practice_date}|${a.player_id}`) }));
    },
    onPlayer(type, row) {
      if (!row?.id) return;
      setState((s) => ({ players: upsertBy(s.players, row, (p) => p.id).sort(byPlayerOrder) }));
    },
    onPlay(type, row) {
      if (!row?.id) return;
      setState((s) => {
        const exists = s.plays.some((r) => r.id === row.id);
        let plays;
        if (type === 'INSERT' && !exists) plays = [...s.plays, { ...row, _sync: 'saved' }].sort(byOccurred);
        else plays = s.plays.map((r) => (r.id === row.id ? { ...r, ...row, _sync: 'saved' } : r));
        if (!outbox.ops.some((o) => o.id === row.id)) return { plays };
        return { plays: [...applyPendingPlayOps(new Map(plays.map((r) => [r.id, r]))).values()] };
      });
    },
    onMatch(type, row) {
      if (!row?.id) return;
      setState((s) => ({ matches: upsertBy(s.matches, { ...row, _sync: 'saved' }, (m) => m.id).sort(byMatchDate) }));
    },
    onFeed: onFeedChange,
    onStaff: onStaffChange,
    onStatus(status) {
      setState({ realtime: status === 'SUBSCRIBED' ? 'on' : 'off' });
    },
  });
}

let windowListeners = false;
function ensureWindowListeners() {
  if (windowListeners) return;
  windowListeners = true;

  const refresh = async () => {
    if (state.auth.status !== 'signedIn') return;
    try {
      // 서버 시각(updated_at) 기준으로 마지막으로 받은 변화 10분 전부터 다시 받는다
      let latest = null;
      for (const r of state.serves) if (r.updated_at && (!latest || r.updated_at > latest)) latest = r.updated_at;
      const since = latest ? new Date(new Date(latest).getTime() - 10 * 60 * 1000).toISOString() : '1970-01-01T00:00:00Z';
      let latestPlay = null;
      for (const r of state.plays) if (r.updated_at && (!latestPlay || r.updated_at > latestPlay)) latestPlay = r.updated_at;
      const playSince = latestPlay ? new Date(new Date(latestPlay).getTime() - 10 * 60 * 1000).toISOString() : '1970-01-01T00:00:00Z';
      const [recent, players, attendance, scout] = await Promise.all([
        backend.fetchServesSince(since),
        backend.fetchPlayers(),
        backend.fetchAttendance(),
        backend.fetchScoutSince ? backend.fetchScoutSince(playSince) : null,
      ]);
      setState((s) => {
        const map = new Map(s.serves.map((r) => [r.id, r]));
        for (const r of recent) map.set(r.id, { ...map.get(r.id), ...r, _sync: 'saved' });
        const next = {
          serves: [...applyPendingServeOps(map).values()].sort(byOccurred),
          players: players.sort(byPlayerOrder),
          attendance: mergeAttendance(attendance),
        };
        if (scout) {
          const pmap = new Map(s.plays.map((r) => [r.id, r]));
          for (const r of scout.plays) pmap.set(r.id, { ...pmap.get(r.id), ...r, _sync: 'saved' });
          next.plays = [...applyPendingPlayOps(pmap).values()].sort(byOccurred);
          next.matches = mergeMatches(scout.matches);
          next.scoutReady = scout.ready !== false;
        }
        return next;
      });
    } catch {
      // 다음 기회에 다시 맞춘다
    }
    outbox.flush();
    loadFeed();
  };

  window.addEventListener('online', () => {
    setState({ online: true });
    refresh();
  });
  window.addEventListener('offline', () => setState({ online: false }));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') refresh();
  });
}

// 샘플 모드에서도 인터넷 상태는 표시
if (backend.mode === 'demo') {
  window.addEventListener('online', () => setState({ online: true }));
  window.addEventListener('offline', () => setState({ online: false }));
}

// 저장이 끝나지 않았는데 창을 닫으려 하면 경고
window.addEventListener('beforeunload', (e) => {
  if (backend.mode === 'live' && outbox.ops.length) {
    e.preventDefault();
    e.returnValue = '';
  }
});

// ---------------------------------------------------------------------------
// 서브 기록
// ---------------------------------------------------------------------------
/**
 * 서브 1개 기록
 * @param {{playerId:string, targetZone:number|null, result:'in'|'out'|'net', x?:number, y?:number}} input
 */
export function recordServe({ playerId, targetZone, result, x = null, y = null }) {
  if (!canRecord()) {
    toast('기록은 감독님과 기록 담당만 할 수 있어요.', { kind: 'warn' });
    return null;
  }
  const now = new Date();
  // 서버에 보내는 줄 (자동 계산되는 칸과 created_at은 서버가 채운다)
  const row = {
    id: uuid(),
    player_id: playerId,
    practice_date: toKSTDate(now),
    occurred_at: now.toISOString(),
    context: 'practice',
    match_id: null,
    target_zone: targetZone ?? null,
    result,
    land_x: result === 'net' ? null : x,
    land_y: result === 'net' ? null : y,
    recorded_by: state.auth.userId,
  };
  setState((s) => ({
    serves: [...s.serves, { ...row, deleted_at: null, deleted_by: null, _sync: 'pending', _mine: true }],
  }));
  outbox.push({ kind: 'serve.insert', row });
  return row;
}

export function softDeleteServe(id) {
  if (!canRecord()) return;
  const at = new Date().toISOString();
  const by = state.auth.userId;
  // 아직 서버로 보내지 않은 기록이면 보낼 목록에서 빼기만 한다.
  // (나중에 "다시 시도"를 눌러도 지운 기록이 되살아나지 않게)
  const unsent = outbox.ops.find((o) => o.kind === 'serve.insert' && o.row.id === id && o.status !== 'sending');
  if (unsent) {
    outbox.remove(unsent.opId);
    markServe(id, { deleted_at: at, deleted_by: by, _sync: 'saved', _unsent: unsent.row });
    return;
  }
  markServe(id, { deleted_at: at, deleted_by: by });
  outbox.push({ kind: 'serve.softDelete', id, at, by });
}

export function restoreServe(id) {
  if (!canRecord()) return;
  const row = state.serves.find((r) => r.id === id);
  if (row?._unsent) {
    const original = row._unsent;
    markServe(id, { deleted_at: null, deleted_by: null, _sync: 'pending', _unsent: undefined });
    outbox.push({ kind: 'serve.insert', row: original });
    return;
  }
  markServe(id, { deleted_at: null, deleted_by: null });
  outbox.push({ kind: 'serve.restore', id });
}

/** 이 기기에서 마지막으로 기록한 서브 되돌리기 */
export function undoLastServe() {
  const mine = state.serves.filter((r) => r._mine && !r.deleted_at);
  const last = mine[mine.length - 1];
  if (!last) {
    toast('되돌릴 기록이 없어요.', { kind: 'warn' });
    return null;
  }
  softDeleteServe(last.id);
  return last;
}

// ---------------------------------------------------------------------------
// 출석
// ---------------------------------------------------------------------------
export function saveAttendanceDay(date, presentIds) {
  if (!canRecord()) return;
  const players = state.players.filter((p) => !p.deleted_at);
  const rows = players.map((p) => ({
    practice_date: date,
    player_id: p.id,
    present: presentIds.has(p.id),
    recorded_by: state.auth.userId,
  }));
  const activeIds = new Set(players.map((p) => p.id));
  setState((s) => {
    const others = s.attendance.filter((a) => !(a.practice_date === date && activeIds.has(a.player_id)));
    return { attendance: [...others, ...rows.map((r) => ({ ...r, _sync: 'pending' }))] };
  });
  outbox.push({ kind: 'attendance.upsert', rows });
}

// ---------------------------------------------------------------------------
// 선수 (관리자)
// ---------------------------------------------------------------------------
export async function savePlayer(player) {
  if (!isAdmin()) throw new Error('선수 정보는 감독님만 고칠 수 있어요.');
  const saved = await backend.savePlayer(player);
  setState((s) => ({ players: upsertBy(s.players, saved, (p) => p.id).sort(byPlayerOrder) }));
  return saved;
}

export async function setPlayerRetired(id, retired) {
  if (!isAdmin()) return;
  const saved = backend.setPlayerRetired
    ? await backend.setPlayerRetired(id, retired)
    : { ...state.players.find((p) => p.id === id), deleted_at: retired ? new Date().toISOString() : null };
  setState((s) => ({ players: upsertBy(s.players, saved, (p) => p.id).sort(byPlayerOrder) }));
}

export async function uploadPlayerPhoto(player, blob) {
  if (!isAdmin()) return null;
  const path = await backend.uploadPlayerPhoto(player.id, blob);
  return savePlayer({ ...player, photo_path: path });
}

// ---------------------------------------------------------------------------
// 친선경기와 키보드 코드 기록
// ---------------------------------------------------------------------------
/** 새 친선경기 만들기 */
export function createMatch(info) {
  if (!canRecord()) {
    toast('경기는 감독님과 기록 담당만 만들 수 있어요.', { kind: 'warn' });
    return null;
  }
  const row = {
    id: uuid(),
    match_date: info.match_date,
    opponent: info.opponent.trim(),
    venue: info.venue?.trim() || null,
    best_of: info.best_of,
    set_points: info.set_points,
    final_set_points: info.final_set_points,
    note: info.note?.trim() || null,
    created_by: state.auth.userId,
  };
  const now = new Date().toISOString();
  setState((s) => ({
    matches: [{ ...row, finished_at: null, created_at: now, updated_at: now, deleted_at: null, deleted_by: null, _sync: 'pending', _mine: true }, ...s.matches].sort(byMatchDate),
  }));
  outbox.push({ kind: 'match.insert', row });
  return row;
}

/** 경기 정보 고치기 (상대 팀 이름, 끝 표시, 삭제 표시 등) */
export function updateMatch(id, patch) {
  if (!canRecord()) return;
  markMatch(id, patch);
  outbox.push({ kind: 'match.update', id, patch });
}

export function deleteMatch(id) {
  updateMatch(id, { deleted_at: new Date().toISOString(), deleted_by: state.auth.userId });
}

/**
 * 코드 기록 저장 (여러 줄이면 차례로). 화면에 먼저 보이고 저장은 뒤에서 한다.
 * @param {Array<object>} items play_events 한 줄에 들어갈 값 (id, 시각, 기록자는 여기서 채움)
 */
export function recordPlays(items) {
  if (!canRecord()) {
    toast('기록은 감독님과 기록 담당만 할 수 있어요.', { kind: 'warn' });
    return [];
  }
  const base = Date.now();
  const rows = items.map((it, i) => {
    const at = new Date(base + i); // 같은 줄에 적은 코드는 1/1000초씩 차이를 두어 순서를 지킨다
    return {
      id: uuid(),
      context: it.context,
      match_id: it.match_id ?? null,
      set_no: it.set_no ?? null,
      practice_date: it.practice_date || toKSTDate(at),
      occurred_at: at.toISOString(),
      kind: it.kind,
      team: it.team,
      player_id: it.player_id ?? null,
      jersey: it.jersey ?? null,
      skill: it.skill ?? null,
      skill_type: it.skill_type ?? null,
      effect: it.effect ?? null,
      zone: it.zone ?? null,
      serve_order: it.serve_order ?? null,
      lineup: it.lineup ?? null,
      lineup_reason: it.lineup_reason ?? null,
      code: it.code,
      recorded_by: state.auth.userId,
    };
  });
  setState((s) => ({
    plays: [...s.plays, ...rows.map((r) => ({ ...r, created_at: r.occurred_at, updated_at: r.occurred_at, deleted_at: null, deleted_by: null, _sync: 'pending', _mine: true }))],
  }));
  rows.forEach((row) => outbox.push({ kind: 'play.insert', row }));
  return rows;
}

export function softDeletePlay(id) {
  if (!canRecord()) return;
  const at = new Date().toISOString();
  const by = state.auth.userId;
  const unsent = outbox.ops.find((o) => o.kind === 'play.insert' && o.row.id === id && o.status !== 'sending');
  if (unsent) {
    outbox.remove(unsent.opId);
    markPlay(id, { deleted_at: at, deleted_by: by, _sync: 'saved', _unsent: unsent.row });
    return;
  }
  markPlay(id, { deleted_at: at, deleted_by: by });
  outbox.push({ kind: 'play.softDelete', id, at, by });
}

export function restorePlay(id) {
  if (!canRecord()) return;
  const row = state.plays.find((r) => r.id === id);
  if (row?._unsent) {
    const original = row._unsent;
    markPlay(id, { deleted_at: null, deleted_by: null, _sync: 'pending', _unsent: undefined });
    outbox.push({ kind: 'play.insert', row: original });
    return;
  }
  markPlay(id, { deleted_at: null, deleted_by: null });
  outbox.push({ kind: 'play.restore', id });
}

/** 이 기기에서 마지막으로 기록한 코드 되돌리기 (세트 시작은 빼고) */
export function undoLastPlay(filter = () => true) {
  const mine = state.plays.filter((r) => r._mine && !r.deleted_at && r.kind !== 'set_start' && r.kind !== 'lineup' && filter(r));
  const last = mine.sort((a, b) => (a.occurred_at < b.occurred_at ? -1 : 1))[mine.length - 1];
  if (!last) {
    toast('되돌릴 기록이 없어요.', { kind: 'warn' });
    return null;
  }
  softDeletePlay(last.id);
  return last;
}
