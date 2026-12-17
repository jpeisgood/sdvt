// 실제 저장소 (Supabase)
// 데이터 안전 원칙
// - 기록은 한 줄씩 insert 한다. 목록을 통째로 덮어쓰는 호출은 없다.
// - 같은 기록을 다시 보내도(재전송) id가 같아서 한 번만 저장된다.
// - 한 번에 1000줄까지만 오는 제한이 있으므로 항상 끝까지 나눠서 받는다.
import { CONFIG } from '../config.js';

const PAGE = 1000;
// 피드백존·포토존 표 (저장 대기열이 이 표에만 쓰게 제한)
const FEED_TABLE_OF = { logs: 'training_logs', comments: 'comments', albums: 'photo_albums', photos: 'photos', videos: 'videos', videoNotes: 'video_notes' };

function emailOf(username) {
  return `${String(username).trim().toLowerCase()}@${CONFIG.AUTH_EMAIL_DOMAIN}`;
}

/** 화면에 보여줄 수 있는 오류 */
function userError(message) {
  return Object.assign(new Error(message), { user: true });
}

/** 저장 오류를 "잠시 후 다시 시도하면 되는 오류"와 "고쳐야 하는 오류"로 나눈다 */
function classify(error, status) {
  const message = error?.message || '알 수 없는 오류';
  const e = new Error(message);
  e.code = error?.code;
  e.status = status;
  const network = !status || /fetch|network|timeout|load failed/i.test(message);
  e.auth = status === 401 || error?.code === 'PGRST301' || error?.code === 'PGRST303';
  e.transient = network || e.auth || status >= 500 || status === 408 || status === 429;
  if (error?.code === '42501') e.hint = '권한이 없어요. 관리자나 기록 담당만 기록할 수 있어요.';
  return e;
}

/** 아직 만들지 않은 표인지 (0002 설치 전) */
function isMissingTable(error) {
  return error?.code === 'PGRST205' || error?.code === '42P01' || /does not exist|schema cache/i.test(error?.message || '');
}

function authMessage(error) {
  const m = error?.message || '';
  if (/invalid login credentials/i.test(m)) return '아이디나 비밀번호가 맞지 않아요.';
  if (/already registered|already exists/i.test(m)) return '이미 쓰고 있는 아이디예요.';
  if (/password should be at least/i.test(m)) return '비밀번호는 6자 이상으로 정해 주세요.';
  if (/database error saving new user/i.test(m)) return '초대코드가 맞지 않거나 이미 다 쓰인 코드예요.';
  if (/email not confirmed/i.test(m)) return '계정 확인이 아직 안 됐어요. 감독님께 문의해 주세요.';
  if (/fetch|network/i.test(m)) return '인터넷 연결을 확인해 주세요.';
  return `로그인 중 문제가 생겼어요. (${m})`;
}

export function createSupabaseBackend() {
  const sb = window.supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'sdvt-auth' },
  });

  async function fetchAll(build) {
    const rows = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await build().range(from, from + PAGE - 1);
      if (error) throw error;
      rows.push(...data);
      if (data.length < PAGE) break;
    }
    return rows;
  }

  async function rpc(name, args) {
    const { data, error } = await sb.rpc(name, args);
    if (error) throw error;
    return data;
  }

  const photoCache = new Map();
  const teamCache = new Map();

  return {
    mode: 'live',
    client: sb,

    async getSession() {
      const { data } = await sb.auth.getSession();
      return data.session;
    },

    onAuthChange(cb) {
      const { data } = sb.auth.onAuthStateChange((event, session) => cb(event, session));
      return () => data.subscription.unsubscribe();
    },

    async signIn({ username, password }) {
      const { data, error } = await sb.auth.signInWithPassword({ email: emailOf(username), password });
      if (error) throw userError(authMessage(error));
      return data.session;
    },

    async signUp({ username, password, displayName, inviteCode }) {
      const code = String(inviteCode).trim().toUpperCase();
      if (!(await rpc('check_invite', { p_code: code }))) {
        throw userError('초대코드가 맞지 않아요. 감독님께 다시 확인해 주세요.');
      }
      if (!(await rpc('username_available', { p_username: username }))) {
        throw userError('이미 쓰고 있는 아이디예요. 다른 아이디를 정해 주세요.');
      }
      const { data, error } = await sb.auth.signUp({
        email: emailOf(username),
        password,
        options: { data: { username: username.trim().toLowerCase(), display_name: displayName.trim(), invite_code: code } },
      });
      if (error) throw userError(authMessage(error));
      if (!data.session) {
        throw userError('가입은 됐지만 바로 로그인되지 않았어요. Supabase에서 "Confirm email" 설정을 꺼야 해요.');
      }
      return data.session;
    },

    async signOut() {
      await sb.auth.signOut();
    },

    async fetchProfile(userId) {
      const { data, error } = await sb.from('profiles').select('*').eq('id', userId).maybeSingle();
      if (error) throw error;
      return data;
    },

    async updateMyProfile(userId, patch) {
      const { error, status } = await sb.from('profiles').update(patch).eq('id', userId);
      if (error) throw classify(error, status);
    },

    async loadAll() {
      const [players, attendance, serves, scout] = await Promise.all([
        fetchAll(() => sb.from('players').select('*').order('created_at').order('id')),
        fetchAll(() => sb.from('attendance').select('*').order('practice_date').order('player_id')),
        fetchAll(() => sb.from('serve_events').select('*').order('created_at').order('id')),
        this.fetchScoutSince(null),
      ]);
      return { players, attendance, serves, matches: scout.matches, plays: scout.plays, scoutReady: scout.ready };
    },

    /** 친선경기와 코드 기록 받기. 표가 아직 없으면(0002 설치 전) 빈 목록과 ready:false */
    async fetchScoutSince(iso) {
      try {
        const [matches, plays] = await Promise.all([
          fetchAll(() => sb.from('matches').select('*').order('created_at').order('id')),
          fetchAll(() => {
            const q = sb.from('play_events').select('*');
            return iso ? q.gte('updated_at', iso).order('updated_at').order('id') : q.order('created_at').order('id');
          }),
        ]);
        return { ready: true, matches, plays };
      } catch (error) {
        if (isMissingTable(error)) return { ready: false, matches: [], plays: [] };
        throw error;
      }
    },

    /** 피드백존·포토존 자료. 표가 아직 없으면(0003 설치 전) ready:false */
    async fetchFeed() {
      try {
        const [logs, comments, albums, photos, likes, people] = await Promise.all([
          fetchAll(() => sb.from('training_logs').select('*').order('created_at').order('id')),
          fetchAll(() => sb.from('comments').select('*').order('created_at').order('id')),
          fetchAll(() => sb.from('photo_albums').select('*').order('created_at').order('id')),
          fetchAll(() => sb.from('photos').select('*').order('created_at').order('id')),
          fetchAll(() => sb.from('photo_likes').select('*').order('created_at').order('photo_id').order('user_id')),
          fetchAll(() => sb.from('profiles').select('id, display_name, player_id, role').order('created_at').order('id')),
        ]);
        return { ready: true, logs, comments, albums, photos, likes, people };
      } catch (error) {
        if (isMissingTable(error)) {
          const people = await fetchAll(() => sb.from('profiles').select('id, display_name, player_id, role').order('created_at').order('id')).catch(() => []);
          return { ready: false, logs: [], comments: [], albums: [], photos: [], likes: [], people };
        }
        throw error;
      }
    },

    /** 감독 락커와 영상 분석 자료. 표가 아직 없으면(0004 설치 전) ready:false */
    async fetchMedia() {
      try {
        const [staff, videos, videoNotes] = await Promise.all([
          fetchAll(() => sb.from('staff').select('*').order('created_at').order('id')),
          fetchAll(() => sb.from('videos').select('*').order('created_at').order('id')),
          fetchAll(() => sb.from('video_notes').select('*').order('created_at').order('id')),
        ]);
        return { ready: true, staff, videos, videoNotes };
      } catch (error) {
        if (isMissingTable(error)) return { ready: false, staff: [], videos: [], videoNotes: [] };
        throw error;
      }
    },

    /** 저장 공간을 얼마나 썼는지 (바이트). 알 수 없으면 null */
    async storageUsed() {
      const { data, error } = await sb.rpc('storage_used_bytes');
      if (error || data == null) return null;
      return Number(data);
    },

    /** 감독 락커 저장 (처음이면 새 줄) */
    async saveStaff(row) {
      const { id, created_at, updated_at, ...fields } = row;
      const q = id ? sb.from('staff').update(fields).eq('id', id) : sb.from('staff').insert(fields);
      const { data, error, status } = await q.select().single();
      if (error) throw classify(error, status);
      return data;
    },

    /** 감독님 사진: 선수 사진과 같은 비공개 저장소의 staff/ 폴더 */
    async uploadStaffPhoto(staffId, blob) {
      const path = `staff/${staffId}/${Date.now()}.jpg`;
      const { error } = await sb.storage.from('player-photos').upload(path, blob, { contentType: 'image/jpeg', upsert: false });
      if (error) throw userError(`사진을 올리지 못했어요. (${error.message})`);
      return path;
    },

    /** 영상 올리기: <내 id>/<영상 id>.mp4 + 목록 그림 .jpg (같은 파일을 다시 보내도 한 번만 저장) */
    async uploadTeamVideo(userId, videoId, video, poster) {
      const path = `${userId}/${videoId}.mp4`;
      const posterPath = poster ? `${userId}/${videoId}.jpg` : null;
      const put = async (p, blob, type) => {
        const { error } = await sb.storage.from('team-videos').upload(p, blob, { contentType: type, upsert: false });
        if (error && !/already exists|duplicate/i.test(error.message || '')) {
          throw userError(/exceeded|too large|maximum/i.test(error.message || '')
            ? '영상 파일이 너무 커요. 더 짧게 잘라서 올려 주세요.'
            : `영상을 올리지 못했어요. (${error.message})`);
        }
      };
      await put(path, video, 'video/mp4');
      if (poster) await put(posterPath, poster, 'image/jpeg').catch(() => null);
      return { path, poster_path: posterPath };
    },

    /** 영상·목록 그림 주소 여러 개 한 번에 (2시간짜리 임시 주소) */
    async teamVideoUrls(paths) {
      const out = {};
      for (let i = 0; i < paths.length; i += 100) {
        const chunk = paths.slice(i, i + 100);
        const { data, error } = await sb.storage.from('team-videos').createSignedUrls(chunk, 7200);
        if (error) continue;
        for (const d of data || []) if (d.signedUrl && d.path) out[d.path] = d.signedUrl;
      }
      return out;
    },

    /** 감독님만: 이미 삭제 표시한 영상의 파일을 완전히 지우기 (정보 줄은 남김) */
    async removeVideoFiles(paths) {
      const { error } = await sb.storage.from('team-videos').remove(paths.filter(Boolean));
      if (error) throw userError(`파일을 지우지 못했어요. (${error.message})`);
    },

    /** 포토존 사진 올리기: <내 id>/<사진 id>.jpg (같은 파일을 다시 보내도 한 번만 저장) */
    async uploadTeamPhoto(userId, photoId, blob) {
      const path = `${userId}/${photoId}.jpg`;
      const { error } = await sb.storage.from('team-photos').upload(path, blob, { contentType: 'image/jpeg', upsert: false });
      if (error && !/already exists|duplicate/i.test(error.message || '')) {
        throw userError(`사진을 올리지 못했어요. (${error.message})`);
      }
      return path;
    },

    /** 포토존 사진 주소 여러 개 한 번에 (1시간짜리 임시 주소) */
    async teamPhotoUrls(paths) {
      const out = {};
      const need = [];
      for (const p of paths) {
        const hit = teamCache.get(p);
        if (hit && hit.expires > Date.now()) out[p] = hit.url;
        else need.push(p);
      }
      for (let i = 0; i < need.length; i += 100) {
        const chunk = need.slice(i, i + 100);
        const { data, error } = await sb.storage.from('team-photos').createSignedUrls(chunk, 3600);
        if (error) continue;
        for (const d of data || []) {
          if (!d.signedUrl || !d.path) continue;
          teamCache.set(d.path, { url: d.signedUrl, expires: Date.now() + 50 * 60 * 1000 });
          out[d.path] = d.signedUrl;
        }
      }
      return out;
    },

    /** 다시 연결됐을 때 빠진 변화 채우기 (새 기록 + 다른 기기에서 지우거나 되살린 기록) */
    async fetchServesSince(iso) {
      return fetchAll(() => sb.from('serve_events').select('*').gte('updated_at', iso).order('updated_at').order('id'));
    },
    async fetchPlayers() {
      return fetchAll(() => sb.from('players').select('*').order('created_at').order('id'));
    },
    async fetchAttendance() {
      return fetchAll(() => sb.from('attendance').select('*').order('practice_date').order('player_id'));
    },

    /** 저장 대기열의 작업 하나 실행 */
    async exec(op) {
      if (op.kind === 'serve.insert') {
        const { error, status } = await sb.from('serve_events').insert(op.row);
        if (error && error.code !== '23505') throw classify(error, status); // 23505 = 이미 저장됨
        return;
      }
      if (op.kind === 'serve.softDelete') {
        const { error, status } = await sb
          .from('serve_events')
          .update({ deleted_at: op.at, deleted_by: op.by })
          .eq('id', op.id)
          .is('deleted_at', null);
        if (error) throw classify(error, status);
        return;
      }
      if (op.kind === 'serve.restore') {
        const { error, status } = await sb.from('serve_events').update({ deleted_at: null, deleted_by: null }).eq('id', op.id);
        if (error) throw classify(error, status);
        return;
      }
      if (op.kind === 'play.insert') {
        const { error, status } = await sb.from('play_events').insert(op.row);
        if (error && error.code !== '23505') throw classify(error, status);
        return;
      }
      if (op.kind === 'play.softDelete') {
        const { error, status } = await sb
          .from('play_events')
          .update({ deleted_at: op.at, deleted_by: op.by })
          .eq('id', op.id)
          .is('deleted_at', null);
        if (error) throw classify(error, status);
        return;
      }
      if (op.kind === 'play.restore') {
        const { error, status } = await sb.from('play_events').update({ deleted_at: null, deleted_by: null }).eq('id', op.id);
        if (error) throw classify(error, status);
        return;
      }
      if (op.kind === 'match.insert') {
        const { error, status } = await sb.from('matches').insert(op.row);
        if (error && error.code !== '23505') throw classify(error, status);
        return;
      }
      if (op.kind === 'match.update') {
        const { error, status } = await sb.from('matches').update(op.patch).eq('id', op.id);
        if (error) throw classify(error, status);
        return;
      }
      if (op.kind === 'attendance.upsert') {
        const { error, status } = await sb.from('attendance').upsert(op.rows, { onConflict: 'practice_date,player_id' });
        if (error) throw classify(error, status);
        return;
      }
      if (op.kind === 'feed.insert' || op.kind === 'feed.update') {
        const table = FEED_TABLE_OF[op.key];
        if (!table) throw Object.assign(new Error(`알 수 없는 표: ${op.key}`), { transient: false });
        const { error, status } = op.kind === 'feed.insert'
          ? await sb.from(table).insert(op.row)
          : await sb.from(table).update(op.patch).eq('id', op.id);
        if (error && !(op.kind === 'feed.insert' && error.code === '23505')) throw classify(error, status);
        return;
      }
      if (op.kind === 'like.add') {
        const { error, status } = await sb.from('photo_likes').insert(op.row);
        if (error && error.code !== '23505') throw classify(error, status);
        return;
      }
      if (op.kind === 'like.remove') {
        const { error, status } = await sb.from('photo_likes').delete().eq('photo_id', op.photo_id).eq('user_id', op.user_id);
        if (error) throw classify(error, status);
        return;
      }
      throw Object.assign(new Error(`알 수 없는 작업: ${op.kind}`), { transient: false });
    },

    /** 다른 기기에서 생긴 변화 받기 */
    subscribe({ onServe, onAttendance, onPlayer, onPlay, onMatch, onFeed, onStaff, onStatus }) {
      const channel = sb
        .channel('sdvt-live')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'serve_events' }, (p) => onServe?.(p.eventType, p.new, p.old))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'attendance' }, (p) => onAttendance?.(p.eventType, p.new, p.old))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'players' }, (p) => onPlayer?.(p.eventType, p.new, p.old))
        .subscribe((status) => onStatus?.(status));
      // 경기·코드 기록은 따로 연결한다. 표가 아직 없어도(0002 설치 전) 서브 실시간 반영은 그대로 동작하게.
      const scout = sb
        .channel('sdvt-scout')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'play_events' }, (p) => onPlay?.(p.eventType, p.new, p.old))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'matches' }, (p) => onMatch?.(p.eventType, p.new, p.old))
        .subscribe();
      // 피드백존·포토존도 따로 연결한다 (0003 설치 전이어도 다른 실시간 반영은 그대로)
      let feed = sb.channel('sdvt-feed');
      for (const table of ['training_logs', 'comments', 'photo_albums', 'photos', 'photo_likes']) {
        feed = feed.on('postgres_changes', { event: '*', schema: 'public', table }, (p) => onFeed?.(table, p.eventType, p.new, p.old));
      }
      feed.subscribe();
      // 감독 락커·영상 분석도 따로 연결한다 (0004 설치 전이어도 다른 실시간 반영은 그대로)
      const media = sb
        .channel('sdvt-media')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'videos' }, (p) => onFeed?.('videos', p.eventType, p.new, p.old))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'video_notes' }, (p) => onFeed?.('video_notes', p.eventType, p.new, p.old))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'staff' }, (p) => onStaff?.(p.eventType, p.new, p.old))
        .subscribe();
      return () => {
        sb.removeChannel(channel);
        sb.removeChannel(scout);
        sb.removeChannel(feed);
        sb.removeChannel(media);
      };
    },

    async savePlayer(player) {
      const { id, created_at, updated_at, deleted_at, ...fields } = player;
      if (id) {
        const { data, error, status } = await sb.from('players').update(fields).eq('id', id).select().single();
        if (error) throw classify(error, status);
        return data;
      }
      const { data, error, status } = await sb.from('players').insert(fields).select().single();
      if (error) throw classify(error, status);
      return data;
    },

    async setPlayerRetired(id, retired) {
      const { data, error, status } = await sb
        .from('players')
        .update({ deleted_at: retired ? new Date().toISOString() : null })
        .eq('id', id)
        .select()
        .single();
      if (error) throw classify(error, status);
      return data;
    },

    async uploadPlayerPhoto(playerId, blob) {
      const path = `${playerId}/${Date.now()}.jpg`;
      const { error } = await sb.storage.from('player-photos').upload(path, blob, { contentType: 'image/jpeg', upsert: false });
      if (error) throw userError(`사진을 올리지 못했어요. (${error.message})`);
      return path;
    },

    async photoUrl(path) {
      if (!path) return null;
      const hit = photoCache.get(path);
      if (hit && hit.expires > Date.now()) return hit.url;
      const { data, error } = await sb.storage.from('player-photos').createSignedUrl(path, 3600);
      if (error) return null;
      photoCache.set(path, { url: data.signedUrl, expires: Date.now() + 50 * 60 * 1000 });
      return data.signedUrl;
    },

    admin: {
      async listMembers() {
        const { data, error } = await sb.from('profiles').select('*').order('created_at');
        if (error) throw error;
        return data;
      },
      async setRole(userId, role) {
        await rpc('set_member_role', { p_user: userId, p_role: role });
      },
      async setActive(userId, active) {
        await rpc('set_member_active', { p_user: userId, p_active: active });
      },
      async linkPlayer(userId, playerId) {
        await rpc('link_member_player', { p_user: userId, p_player: playerId });
      },
      async listInvites() {
        const { data, error } = await sb.from('invite_codes').select('*').order('created_at', { ascending: false });
        if (error) throw error;
        return data;
      },
      async createInvite(invite) {
        const { data, error } = await sb.from('invite_codes').insert(invite).select().single();
        if (error) throw error;
        return data;
      },
      async setInviteActive(code, active) {
        const { error } = await sb.from('invite_codes').update({ active }).eq('code', code);
        if (error) throw error;
      },
    },
  };
}
