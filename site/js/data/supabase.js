// 실제 저장소 (Supabase)
// 데이터 안전 원칙
// - 기록은 한 줄씩 insert 한다. 목록을 통째로 덮어쓰는 호출은 없다.
// - 같은 기록을 다시 보내도(재전송) id가 같아서 한 번만 저장된다.
// - 한 번에 1000줄까지만 오는 제한이 있으므로 항상 끝까지 나눠서 받는다.
import { CONFIG } from '../config.js';

const PAGE = 1000;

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
      const [players, attendance, serves] = await Promise.all([
        fetchAll(() => sb.from('players').select('*').order('created_at').order('id')),
        fetchAll(() => sb.from('attendance').select('*').order('practice_date').order('player_id')),
        fetchAll(() => sb.from('serve_events').select('*').order('created_at').order('id')),
      ]);
      return { players, attendance, serves };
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
      if (op.kind === 'attendance.upsert') {
        const { error, status } = await sb.from('attendance').upsert(op.rows, { onConflict: 'practice_date,player_id' });
        if (error) throw classify(error, status);
        return;
      }
      throw Object.assign(new Error(`알 수 없는 작업: ${op.kind}`), { transient: false });
    },

    /** 다른 기기에서 생긴 변화 받기 */
    subscribe({ onServe, onAttendance, onPlayer, onStatus }) {
      const channel = sb
        .channel('sdvt-live')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'serve_events' }, (p) => onServe?.(p.eventType, p.new, p.old))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'attendance' }, (p) => onAttendance?.(p.eventType, p.new, p.old))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'players' }, (p) => onPlayer?.(p.eventType, p.new, p.old))
        .subscribe((status) => onStatus?.(status));
      return () => sb.removeChannel(channel);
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
