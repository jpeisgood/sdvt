// 팀 관리 (감독님 전용): 팀원 역할 · 초대코드 · 기록 내려받기
import { useEffect, useState } from 'preact/hooks';
import { html, cx } from '../lib/html.js';
import { Icon } from '../ui/icons.js';
import { Empty, PageHead } from '../ui/common.js';
import { useStore, isAdmin, backend, toast } from '../data/store.js';
import { ROLE_LABEL, CONFIG } from '../config.js';
import { fmtDot, fmtTime, todayKST, toKSTDate, schoolGrade } from '../lib/dates.js';
import { isOnTarget, landZone } from '../data/stats.js';
import { SKILL_NAME, EFFECT_SHORT, SLOTS, describePlay, normalizeLineup } from '../lib/scout.js';
import { CoachAdminCard } from './Coach.js';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 헷갈리는 0/O, 1/I 제외

function newCode(len = 8) {
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  return [...bytes].map((b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
}

function adminError(err) {
  const m = err?.message || '';
  if (err?.user) return m;
  if (/CANNOT_DEMOTE_SELF/.test(m)) return '내 계정의 감독님 권한은 스스로 내릴 수 없어요.';
  if (/CANNOT_DEACTIVATE_SELF/.test(m)) return '내 계정은 스스로 중지할 수 없어요.';
  if (/ADMIN_ONLY|42501/.test(m) || err?.code === '42501') return '감독님 계정만 할 수 있어요.';
  if (/duplicate key|23505/.test(m) || err?.code === '23505') return '이미 있는 코드예요. 다른 코드를 만들어 주세요.';
  if (/fetch|network/i.test(m)) return '인터넷 연결을 확인해 주세요.';
  return `처리하지 못했어요. (${m})`;
}

async function copyText(text, done = '복사했어요.') {
  try {
    await navigator.clipboard.writeText(text);
    toast(done);
  } catch {
    window.prompt('아래 글을 길게 눌러 복사해 주세요.', text);
  }
}

// ---------------------------------------------------------------------------
// 팀원
// ---------------------------------------------------------------------------
function Members({ players, meId }) {
  const [list, setList] = useState(null);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);

  async function load() {
    try {
      setError('');
      setList(await backend.admin.listMembers());
    } catch (err) {
      setError(adminError(err));
    }
  }
  useEffect(() => {
    load();
  }, []);

  async function act(id, fn, okText) {
    setBusyId(id);
    try {
      await fn();
      toast(okText);
      await load();
    } catch (err) {
      toast(adminError(err), { kind: 'error', ttl: 5000 });
    } finally {
      setBusyId(null);
    }
  }

  const activePlayers = players.filter((p) => !p.deleted_at);

  return html`<section class="card card--pad admin-card" aria-labelledby="members-title">
    <div class="card__head">
      <div>
        <h2 class="card__title" id="members-title"><${Icon} name="people" /> 팀원</h2>
        <p class="card__sub">기록 담당으로 바꾸면 서브·출석을 기록할 수 있어요. 계정과 선수를 연결하면 내 기록을 바로 볼 수 있어요.</p>
      </div>
    </div>
    ${error ? html`<p class="form-error">${error}</p>` : null}
    ${!list && !error ? html`<p class="muted small"><${Icon} name="refresh" class="spin" size=${16} /> 불러오는 중…</p>` : null}
    ${list && !list.length ? html`<${Empty} icon="people" title="아직 가입한 팀원이 없어요" text="아래에서 초대코드를 만들어 팀원에게 알려 주세요." />` : null}
    ${list && list.length
      ? html`<ul class="members">
          ${list.map((m) => {
            const me = m.id === meId;
            const busy = busyId === m.id;
            return html`<li key=${m.id} class=${cx('member', !m.active && 'is-off')}>
              <span class="member__avatar" aria-hidden="true">${(m.display_name || '?').slice(0, 1)}</span>
              <span class="member__id">
                <b>${m.display_name}${me ? html` <span class="chip chip--navy">나</span>` : null}</b>
                <span class="muted small">@${m.username}${m.active ? '' : ' · 사용 중지'}</span>
              </span>
              <label class="member__field">
                <span class="sr-only">역할</span>
                <select
                  class="select select--sm"
                  value=${m.role}
                  disabled=${me || busy}
                  onChange=${(e) => {
                    const role = e.currentTarget.value;
                    act(m.id, () => backend.admin.setRole(m.id, role), `${m.display_name}: ${ROLE_LABEL[role]}(으)로 바꿨어요.`);
                  }}
                >
                  ${['admin', 'recorder', 'member'].map((r) => html`<option value=${r}>${ROLE_LABEL[r]}</option>`)}
                </select>
              </label>
              <label class="member__field">
                <span class="sr-only">연결된 선수</span>
                <select
                  class="select select--sm"
                  value=${m.player_id || ''}
                  disabled=${busy}
                  onChange=${(e) => {
                    const pid = e.currentTarget.value || null;
                    act(m.id, () => backend.admin.linkPlayer(m.id, pid), pid ? '선수와 연결했어요.' : '선수 연결을 풀었어요.');
                  }}
                >
                  <option value="">선수 연결 안 함</option>
                  ${activePlayers.map((p) => html`<option value=${p.id}>${p.number ?? '–'}번 ${p.name}</option>`)}
                </select>
              </label>
              <button
                type="button"
                class=${cx('btn btn--sm', m.active ? 'btn--ghost' : 'btn--primary')}
                disabled=${me || busy}
                onClick=${() => {
                  if (m.active && !window.confirm(`${m.display_name} 계정을 사용 중지할까요? 기록은 그대로 남고, 다시 켤 수 있어요.`)) return;
                  act(m.id, () => backend.admin.setActive(m.id, !m.active), m.active ? '사용을 중지했어요.' : '다시 사용할 수 있게 했어요.');
                }}
              >${m.active ? '사용 중지' : '다시 켜기'}</button>
            </li>`;
          })}
        </ul>`
      : null}
  </section>`;
}

// ---------------------------------------------------------------------------
// 초대코드
// ---------------------------------------------------------------------------
function Invites() {
  const [list, setList] = useState(null);
  const [error, setError] = useState('');
  const [form, setForm] = useState(() => ({ code: newCode(), role: 'member', max_uses: 30, expires: '', note: '' }));
  const [busy, setBusy] = useState(false);
  const siteUrl = `${location.origin}${location.pathname}`;

  async function load() {
    try {
      setError('');
      setList(await backend.admin.listInvites());
    } catch (err) {
      setError(adminError(err));
    }
  }
  useEffect(() => {
    load();
  }, []);

  async function create(e) {
    e.preventDefault();
    const code = form.code.trim().toUpperCase();
    if (!/^[A-Z0-9]{6,16}$/.test(code)) return toast('코드는 영문 대문자와 숫자 6~16자예요.', { kind: 'warn' });
    const max = Number(form.max_uses);
    if (!Number.isInteger(max) || max < 1 || max > 200) return toast('사용 횟수는 1~200 사이로 정해 주세요.', { kind: 'warn' });
    setBusy(true);
    try {
      await backend.admin.createInvite({
        code,
        role: form.role,
        max_uses: max,
        expires_at: form.expires ? new Date(`${form.expires}T23:59:59+09:00`).toISOString() : null,
        note: form.note.trim() || null,
      });
      toast(`초대코드 ${code}를 만들었어요.`);
      setForm({ code: newCode(), role: 'member', max_uses: 30, expires: '', note: '' });
      await load();
    } catch (err) {
      toast(adminError(err), { kind: 'error', ttl: 5000 });
    } finally {
      setBusy(false);
    }
  }

  async function toggle(inv) {
    try {
      await backend.admin.setInviteActive(inv.code, !inv.active);
      toast(inv.active ? '코드를 껐어요. 이제 이 코드로는 가입할 수 없어요.' : '코드를 다시 켰어요.');
      await load();
    } catch (err) {
      toast(adminError(err), { kind: 'error' });
    }
  }

  const guide = (inv) =>
    `[${CONFIG.TEAM_NAME} 사이트 가입 안내]\n주소: ${siteUrl}\n초대코드: ${inv.code}\n'처음이에요(가입)'를 누르고 초대코드, 이름, 아이디, 비밀번호를 넣어 주세요.\n초대코드는 우리 팀만 알고 있어야 해요.`;

  return html`<section class="card card--pad admin-card" aria-labelledby="invites-title">
    <div class="card__head">
      <div>
        <h2 class="card__title" id="invites-title"><${Icon} name="key" /> 초대코드</h2>
        <p class="card__sub">주소와 초대코드를 아는 사람만 가입할 수 있어요. 다 쓰였거나 밖으로 새어 나간 코드는 꺼 주세요.</p>
      </div>
    </div>

    <form class="invite-form" onSubmit=${create}>
      <label class="field">
        <span class="field__label">코드</span>
        <span class="input-wrap">
          <input class="input input--code" value=${form.code} maxlength="16" onInput=${(e) => setForm((s) => ({ ...s, code: e.currentTarget.value.toUpperCase().replace(/[^A-Z0-9]/g, '') }))} />
          <button type="button" class="input-wrap__btn" onClick=${() => setForm((s) => ({ ...s, code: newCode() }))}>새로 만들기</button>
        </span>
      </label>
      <label class="field">
        <span class="field__label">가입하면</span>
        <select class="select" value=${form.role} onChange=${(e) => setForm((s) => ({ ...s, role: e.currentTarget.value }))}>
          <option value="member">선수</option>
          <option value="recorder">기록 담당</option>
          <option value="admin">감독님 (관리자)</option>
        </select>
      </label>
      <label class="field">
        <span class="field__label">쓸 수 있는 횟수</span>
        <input class="input" type="number" min="1" max="200" value=${form.max_uses} onInput=${(e) => setForm((s) => ({ ...s, max_uses: e.currentTarget.value }))} />
      </label>
      <label class="field">
        <span class="field__label">마감일 <span class="field__hint">비우면 계속</span></span>
        <input class="input" type="date" min=${todayKST()} value=${form.expires} onInput=${(e) => setForm((s) => ({ ...s, expires: e.currentTarget.value }))} />
      </label>
      <label class="field invite-form__note">
        <span class="field__label">메모</span>
        <input class="input" maxlength="40" placeholder="예) 2027 신입생용" value=${form.note} onInput=${(e) => setForm((s) => ({ ...s, note: e.currentTarget.value }))} />
      </label>
      <button type="submit" class="btn btn--primary invite-form__go" disabled=${busy}><${Icon} name="plus" /> 코드 만들기</button>
    </form>

    ${error ? html`<p class="form-error">${error}</p>` : null}
    ${list && list.length
      ? html`<ul class="invites">
          ${list.map((inv) => {
            const expired = inv.expires_at && new Date(inv.expires_at) < new Date();
            const full = inv.used_count >= inv.max_uses;
            const usable = inv.active && !expired && !full;
            return html`<li key=${inv.code} class=${cx('invite', !usable && 'is-off')}>
              <span class="invite__code num">${inv.code}</span>
              <span class="invite__meta">
                <span class=${cx('chip', inv.role === 'admin' ? 'chip--orange' : inv.role === 'recorder' ? 'chip--navy' : 'chip--line')}>${ROLE_LABEL[inv.role]}</span>
                <span class="small">${inv.used_count}/${inv.max_uses}명 가입</span>
                ${inv.expires_at ? html`<span class="small muted">${fmtDot(toKSTDate(inv.expires_at))}까지</span>` : null}
                ${inv.note ? html`<span class="small muted">${inv.note}</span>` : null}
                ${!inv.active ? html`<span class="chip chip--miss">꺼짐</span>` : expired ? html`<span class="chip chip--miss">마감</span>` : full ? html`<span class="chip chip--hit">다 씀</span>` : html`<span class="chip chip--ok">사용 중</span>`}
              </span>
              <span class="invite__actions">
                <button type="button" class="btn btn--sm" onClick=${() => copyText(guide(inv), '가입 안내 글을 복사했어요. 팀 단톡방에 붙여 넣으면 돼요.')} disabled=${!usable}>
                  <${Icon} name="chat" size=${16} /> 안내 글 복사
                </button>
                <button type="button" class="btn btn--sm btn--ghost" onClick=${() => toggle(inv)}>${inv.active ? '끄기' : '켜기'}</button>
              </span>
            </li>`;
          })}
        </ul>`
      : list
        ? html`<p class="muted small">아직 만든 초대코드가 없어요.</p>`
        : null}
  </section>`;
}

// ---------------------------------------------------------------------------
// 내려받기 (이 기기에 백업 파일 저장)
// ---------------------------------------------------------------------------
function csvCell(v) {
  if (v === null || v === undefined) return '';
  let s = String(v);
  // 엑셀에서 수식으로 실행되지 않게 (숫자는 그대로)
  if (typeof v === 'string' && /^[=+\-@]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
function toCsv(rows) {
  return `﻿${rows.map((r) => r.map(csvCell).join(',')).join('\r\n')}\r\n`;
}
function download(name, text, type) {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function Exports({ players, serves, attendance, matches = [], plays = [], feed = {}, mode }) {
  const day = todayKST();
  const byId = new Map(players.map((p) => [p.id, p]));
  const who = (id) => byId.get(id) || { name: '(알 수 없음)', number: '' };
  const RESULT = { in: '인', out: '아웃', net: '네트' };

  const files = [
    {
      key: 'serves',
      label: '서브 기록',
      count: serves.length,
      make: () =>
        download(
          `sdvt-서브기록-${day}.csv`,
          toCsv([
            ['날짜', '시각', '등번호', '선수', '목표 구역', '결과', '목적타 적중', '낙하 구역', '낙하 x(m)', '낙하 y(m)', '지운 기록', '기록 id'],
            ...serves.map((s) => [
              s.practice_date,
              fmtTime(s.occurred_at),
              who(s.player_id).number,
              who(s.player_id).name,
              s.target_zone,
              RESULT[s.result] || s.result,
              isOnTarget(s) ? 'O' : 'X',
              landZone(s),
              s.land_x,
              s.land_y,
              s.deleted_at ? 'O' : '',
              s.id,
            ]),
          ]),
          'text/csv;charset=utf-8',
        ),
    },
    {
      key: 'plays',
      label: '코드 기록',
      count: plays.length,
      make: () => {
        const matchById = new Map(matches.map((m) => [m.id, m]));
        const playerOf = (r) => (r.player_id ? byId.get(r.player_id) : null);
        download(
          `sdvt-코드기록-${day}.csv`,
          toCsv([
            ['날짜', '시각', '종류', '경기', '세트', '팀', '등번호', '선수', '기술', '평가', '구역', '코드', '설명', '지운 기록', '기록 id'],
            ...plays.map((r) => {
              const m = r.match_id ? matchById.get(r.match_id) : null;
              const pl = playerOf(r);
              return [
                r.practice_date,
                fmtTime(r.occurred_at),
                r.context === 'match' ? '친선경기' : '연습',
                m ? `${m.match_date} vs ${m.opponent}` : '',
                r.set_no ?? '',
                r.team === 'us' ? '우리' : '상대',
                pl ? pl.number : r.jersey ?? '',
                pl ? pl.name : '',
                r.skill ? SKILL_NAME[r.skill] : r.kind === 'point' ? '득점만' : r.kind === 'set_start' ? '세트 시작' : r.kind === 'lineup' ? '코트 배치' : '',
                r.effect ? `${EFFECT_SHORT[r.effect] || ''} (${r.effect})` : '',
                r.zone ?? '',
                r.code,
                Array.isArray(r.lineup)
                  ? `${describePlay(r, playerOf)} · ${normalizeLineup(r.lineup).map((n, i) => `${SLOTS[i].label} ${n ?? '-'}`).join(', ')}`
                  : describePlay(r, playerOf),
                r.deleted_at ? 'O' : '',
                r.id,
              ];
            }),
          ]),
          'text/csv;charset=utf-8',
        );
      },
    },
    {
      key: 'attendance',
      label: '출석',
      count: attendance.length,
      make: () =>
        download(
          `sdvt-출석-${day}.csv`,
          toCsv([
            ['날짜', '등번호', '선수', '출석'],
            ...[...attendance]
              .sort((a, b) => (a.practice_date < b.practice_date ? -1 : a.practice_date > b.practice_date ? 1 : 0))
              .map((a) => [a.practice_date, who(a.player_id).number, who(a.player_id).name, a.present ? '출석' : '결석']),
          ]),
          'text/csv;charset=utf-8',
        ),
    },
    {
      key: 'players',
      label: '선수 명단',
      count: players.length,
      make: () =>
        download(
          `sdvt-선수명단-${day}.csv`,
          toCsv([
            ['등번호', '이름', '학년', '입학년도', '반', '번호', '반 기준 학년도', '생년월일', '키(cm)', '주 포지션', '부 포지션', '데뷔', '특기', '락커에서 내림'],
            ...players.map((p) => [
              p.number,
              p.name,
              schoolGrade(p.entry_year).label,
              p.entry_year,
              p.class_no,
              p.student_no,
              p.class_year,
              p.birth_date,
              p.height_cm,
              p.position_main,
              p.position_sub,
              p.debut_year,
              p.specialty,
              p.deleted_at ? 'O' : '',
            ]),
          ]),
          'text/csv;charset=utf-8',
        ),
    },
  ];

  function all() {
    const strip = (rows) => rows.map(({ _sync, _mine, _unsent, ...r }) => r);
    download(
      `sdvt-전체백업-${day}.json`,
      JSON.stringify(
        {
          app: 'SDVT',
          exported_at: new Date().toISOString(),
          mode,
          players: strip(players),
          attendance: strip(attendance),
          serve_events: strip(serves),
          matches: strip(matches),
          play_events: strip(plays),
          // 피드백존·포토존 (사진은 파일이 아니라 정보만. 사진 파일은 Supabase 저장소에 있어요)
          training_logs: strip(feed.logs || []),
          comments: strip(feed.comments || []),
          photo_albums: strip(feed.albums || []),
          photos: strip(feed.photos || []),
          photo_likes: strip(feed.likes || []),
          // 감독 락커·영상 분석 (영상 파일은 들어가지 않아요)
          staff: strip(feed.staff || []),
          videos: strip(feed.videos || []),
          video_notes: strip(feed.videoNotes || []),
        },
        null,
        2,
      ),
      'application/json',
    );
  }

  return html`<section class="card card--pad admin-card" aria-labelledby="export-title">
    <div class="card__head">
      <div>
        <h2 class="card__title" id="export-title"><${Icon} name="cloud" /> 기록 내려받기</h2>
        <p class="card__sub">언제든 이 기기에 백업 파일을 받아 둘 수 있어요. CSV는 엑셀에서 바로 열려요.${mode === 'demo' ? ' (지금은 미리보기 자료예요)' : ''}</p>
      </div>
    </div>
    <div class="exports">
      ${files.map(
        (f) => html`<button type="button" class="btn" key=${f.key} onClick=${f.make} disabled=${!f.count}>
          <${Icon} name="calendar" size=${18} /> ${f.label} CSV <span class="muted small">${f.count}줄</span>
        </button>`,
      )}
      <button type="button" class="btn btn--primary" onClick=${all}><${Icon} name="shield" size=${18} /> 전체 백업 (JSON)</button>
    </div>
  </section>`;
}

function SafetyCard() {
  return html`<section class="card card--pad admin-card safety" aria-labelledby="safety-title">
    <h2 class="card__title" id="safety-title"><${Icon} name="shield" /> 기록이 사라지지 않게 하는 장치</h2>
    <ul class="safety__list">
      <li><b>한 줄씩 저장</b> 서브 하나가 서버에 한 줄로 따로 저장돼요. 목록을 통째로 덮어쓰는 일이 없어요.</li>
      <li><b>저장 확인</b> 서버가 "저장됨"이라고 답하기 전까지 화면에 저장 중으로 보여요. 인터넷이 끊기면 다시 연결될 때 자동으로 보내요.</li>
      <li><b>지워도 복구</b> 기록을 지우면 "지운 기록" 표시만 하고 남겨 둬요. 언제든 되살릴 수 있어요.</li>
      <li><b>변경 이력</b> 선수 정보, 출석, 기록이 바뀌면 누가 언제 바꿨는지 서버에 남아요.</li>
      <li><b>매일 백업</b> GitHub가 매일 새벽 전체 기록을 비공개 저장소에 백업해요. (설치 안내서 6단계)</li>
    </ul>
  </section>`;
}

export function AdminPage() {
  const { admin, players, serves, attendance, matches, plays, logs, comments, albums, photos, likes, staff, videos, videoNotes, mode, meId } = useStore((s) => ({
    admin: isAdmin(s),
    players: s.players,
    serves: s.serves,
    attendance: s.attendance,
    matches: s.matches,
    plays: s.plays,
    logs: s.logs,
    comments: s.comments,
    albums: s.albums,
    photos: s.photos,
    likes: s.likes,
    staff: s.staff,
    videos: s.videos,
    videoNotes: s.videoNotes,
    mode: s.mode,
    meId: s.auth.userId,
  }));

  if (!admin) {
    return html`<div class="wrap">
      <div class="card">
        <${Empty} icon="shield" title="감독님만 볼 수 있는 화면이에요" text="팀원 관리와 초대코드는 감독님 계정에서만 열려요." />
      </div>
    </div>`;
  }

  return html`<div class="wrap admin">
    <${PageHead}
      kicker="TEAM ADMIN"
      title="팀 관리"
      desc=${mode === 'demo' ? '미리보기 모드예요. 여기서 바꾼 내용은 저장되지 않아요.' : '팀원 권한, 초대코드, 백업을 관리해요.'}
    />
    <div class="admin__grid">
      <${CoachAdminCard} />
      <${Members} players=${players} meId=${meId} />
      <${Invites} />
      <${Exports} players=${players} serves=${serves} attendance=${attendance} matches=${matches} plays=${plays} feed=${{ logs, comments, albums, photos, likes, staff, videos, videoNotes }} mode=${mode} />
      <${SafetyCard} />
    </div>
  </div>`;
}
