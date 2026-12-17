// 락커룸: 락커 한 칸에 유니폼 하나씩. 유니폼을 누르면 선수 프로필.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { html, cx } from '../lib/html.js';
import { Icon } from '../ui/icons.js';
import { Jersey } from '../ui/Jersey.js';
import { Segmented, Sheet, Tile, rateParts, Empty } from '../ui/common.js';
import { CoverBar, CoverCaption, EnterButton } from '../ui/Cover.js';
import { useStore, isAdmin, savePlayer, setPlayerRetired, uploadPlayerPhoto, backend, toast } from '../data/store.js';
import { liveServes, summarize } from '../data/stats.js';
import { classLabel, currentSchoolYear, fmtDot, schoolGrade, todayKST } from '../lib/dates.js';
import { navigate, back, onLinkClick } from '../lib/router.js';
import { POSITIONS, CONFIG } from '../config.js';
import { shrinkImage } from '../lib/util.js';
import { TaggedPhotos } from './Photos.js';
import { CoachLocker, CoachRosterCard, CoachSheet } from './Coach.js';
import { headCoach } from '../data/media.js';

function Hanger() {
  return html`<svg class="lr-locker__hanger" viewBox="0 0 120 40" aria-hidden="true">
    <path d="M60 2a6 6 0 1 1 6 6c-3 0-6 2-6 6v4" fill="none" stroke="#5B5F68" stroke-width="3.2" stroke-linecap="round" />
    <path d="M60 18 12 35h96Z" fill="none" stroke="#3E424B" stroke-width="4" stroke-linejoin="round" />
  </svg>`;
}

/** 락커 한 칸: 나무 틀 + 따뜻한 조명 + 옷걸이에 걸린 유니폼 + 이름표 */
function SceneLocker({ player, index, selected, onOpen }) {
  const g = schoolGrade(player.entry_year);
  return html`<button
    type="button"
    class=${cx('lr-locker', selected && 'is-selected')}
    style=${`--i:${index}`}
    aria-pressed=${selected ? 'true' : 'false'}
    onClick=${() => onOpen(player)}
    aria-label=${`${player.number ?? ''}번 ${player.name}, ${g.label}${player.position_main ? `, ${player.position_main}` : ''}. 프로필 열기`}
  >
    <span class="lr-locker__box">
      <span class="lr-locker__led" aria-hidden="true"></span>
      <span class="lr-locker__hang">
        <${Hanger} />
        <${Jersey} number=${player.number} size=${96} detail selected=${selected} />
      </span>
      <span class="lr-locker__dark" aria-hidden="true"></span>
    </span>
    <span class="lr-locker__plate">${player.name}</span>
  </button>`;
}

const LIGHTS = [
  { x: 15.5, y: 14.6, w: 15 },
  { x: 37, y: 14.6, w: 15 },
  { x: 63, y: 14.6, w: 15 },
  { x: 84.5, y: 14.6, w: 15 },
  { x: 17.5, y: 19.2, w: 12.5 },
  { x: 38.5, y: 19.2, w: 12.5 },
  { x: 61.5, y: 19.2, w: 12.5 },
  { x: 82.5, y: 19.2, w: 12.5 },
];

/** 방 모양(천장·벽·바닥과 주황 띠). 1600×820 기준 좌표 */
function RoomGeometry() {
  return html`<svg class="lr__geo" viewBox="0 0 1600 820" preserveAspectRatio="none" aria-hidden="true">
    <defs>
      <linearGradient id="lrCeil" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#060F24" />
        <stop offset="1" stop-color="#132A53" />
      </linearGradient>
      <linearGradient id="lrWall" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#1B386B" />
        <stop offset="1" stop-color="#0F2449" />
      </linearGradient>
      <linearGradient id="lrSide" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="#081733" />
        <stop offset="1" stop-color="#11284F" />
      </linearGradient>
      <linearGradient id="lrSideR" x1="1" y1="0" x2="0" y2="0">
        <stop offset="0" stop-color="#081733" />
        <stop offset="1" stop-color="#11284F" />
      </linearGradient>
      <linearGradient id="lrFloor" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#2A3346" />
        <stop offset="0.35" stop-color="#1A2235" />
        <stop offset="1" stop-color="#0A1020" />
      </linearGradient>
    </defs>
    <polygon points="0,0 1600,0 1600,150 1496,196 104,196 0,150" fill="url(#lrCeil)" />
    <polygon points="0,150 104,196 104,540 0,590" fill="url(#lrSide)" />
    <polygon points="1600,150 1496,196 1496,540 1600,590" fill="url(#lrSideR)" />
    <rect x="104" y="196" width="1392" height="344" fill="url(#lrWall)" />
    <polygon points="0,590 104,540 1496,540 1600,590 1600,820 0,820" fill="url(#lrFloor)" />
    <g fill="none" stroke="#FF7A1A" stroke-linejoin="round" stroke-linecap="round">
      <polyline points="0,150 104,196 1496,196 1600,150" stroke-width="12" stroke-opacity="0.22" />
      <polyline points="0,150 104,196 1496,196 1600,150" stroke-width="4" />
      <polyline points="0,590 104,540" stroke-width="10" stroke-opacity="0.2" />
      <polyline points="0,590 104,540" stroke-width="3.5" />
      <polyline points="1600,590 1496,540" stroke-width="10" stroke-opacity="0.2" />
      <polyline points="1600,590 1496,540" stroke-width="3.5" />
    </g>
    <line x1="104" y1="540" x2="1496" y2="540" stroke="#000" stroke-opacity="0.35" stroke-width="3" />
  </svg>`;
}

/** 락커룸 장면: 왼쪽 무리 + 가운데 팀 로고 + 오른쪽 무리 */
function LockerScene({ players, selectedId, onOpen, coach = null, showCoach = false, coachSelected = false, onCoach }) {
  const n = players.length;
  const leftN = Math.floor(n / 2);
  const left = players.slice(0, leftN);
  const right = players.slice(leftN);
  const lockerW = Math.min(5, 84 / Math.max(n + (showCoach ? 1.3 : 0), 1)); // 방 너비 대비 % (17명이면 5%)
  const shift = showCoach ? 1 : 0; // 감독 락커가 맨 앞이면 선수 락커 등장 순서를 한 칸 뒤로
  const cols = [
    showCoach ? 'var(--cw)' : '',
    left.length ? `repeat(${left.length}, var(--lw))` : '',
    'var(--ew)',
    right.length ? `repeat(${right.length}, var(--lw))` : '',
  ]
    .filter(Boolean)
    .join(' ');
  const scrollerRef = useRef(null);
  const touchedRef = useRef(false);
  const [canPan, setCanPan] = useState(false);
  const [touched, setTouched] = useState(false);

  // 좁은 화면에서는 방 가운데(팀 로고)부터 보여 주고, 양옆은 밀어서 본다
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return undefined;
    const fit = () => {
      const overflow = el.scrollWidth - el.clientWidth;
      setCanPan(overflow > 4);
      if (!touchedRef.current) el.scrollLeft = overflow / 2;
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const markTouched = () => {
    if (touchedRef.current) return;
    touchedRef.current = true;
    setTouched(true);
  };

  return html`<section class="cover cover--locker" aria-label="락커룸 장면">
    <${CoverBar} />
    <div class="lr__scroller" ref=${scrollerRef} onPointerDown=${markTouched} onWheel=${markTouched} onFocusIn=${markTouched}>
      <div class="lr__room" style=${`--lw:${lockerW}%; --cw:${(lockerW * 1.3).toFixed(2)}%; --ew:11%; --cols:${cols}`}>
        <${RoomGeometry} />
        <div class="lr__lights" aria-hidden="true">
          ${LIGHTS.map(
            (l, i) => html`<span class="lr__light" key=${i} style=${`--i:${i}; left:${l.x}%; top:${l.y}%; width:${l.w}%`}></span>`,
          )}
          ${[16, 37, 63, 84].map((x, i) => html`<span class="lr__vent" key=${`v${i}`} style=${`left:${x}%`}></span>`)}
        </div>
        <div class="lr__lockers" style=${`grid-template-columns:${cols}`}>
          ${showCoach ? html`<${CoachLocker} coach=${coach} selected=${coachSelected} onOpen=${onCoach} />` : null}
          ${left.map((p, i) => html`<${SceneLocker} key=${p.id} player=${p} index=${shift + i} selected=${selectedId === p.id} onOpen=${onOpen} />`)}
          <div class="lr__emblem" aria-hidden="true">
            <img class="lr__emblem-logo" src="./assets/team-logo.png" alt="" width="220" height="178" decoding="async" />
            <span class="lr__emblem-bar"></span>
          </div>
          ${right.map(
            (p, i) => html`<${SceneLocker} key=${p.id} player=${p} index=${shift + leftN + i} selected=${selectedId === p.id} onOpen=${onOpen} />`,
          )}
        </div>
        <div class="lr__bench" aria-hidden="true"><span class="lr__bench-top"></span><span class="lr__bench-legs"></span></div>
        <div class="lr__floor" aria-hidden="true">
          <span class="lr__reflect"></span>
          <img class="lr__floor-logo" src="./assets/team-logo.png" alt="" width="220" height="178" decoding="async" />
        </div>
        ${n === 0
          ? html`<p class="lr__empty">아직 락커가 비어 있어요. 감독님이 선수를 등록하면 유니폼이 걸려요.</p>`
          : null}
      </div>
    </div>
    ${canPan && !touched ? html`<p class="lr__hint" aria-hidden="true"><span>←</span> 옆으로 밀어서 둘러보기 <span>→</span></p>` : null}
    <div class="cover__foot lr__foot">
      <${CoverCaption} kicker="THE LOCKER ROOM" title="락커룸" sub="같은 유니폼, 하나의 팀." />
      <${EnterButton} target="roster" />
    </div>
  </section>`;
}

/** 표지 아래 선수 명단 (바로 입장 → 여기로) */
function RosterCard({ player, onOpen }) {
  const g = schoolGrade(player.entry_year);
  return html`<li>
    <button type="button" class="roster-card" onClick=${() => onOpen(player)} aria-label=${`${player.number ?? ''}번 ${player.name} 프로필 열기`}>
      <span class="roster-card__jersey"><${Jersey} number=${player.number} size=${60} dim=${Boolean(player.deleted_at)} /></span>
      <span class="roster-card__text">
        <span class="roster-card__name"><b class="num">${player.number ?? '–'}</b>${player.name}</span>
        <span class="roster-card__meta">${g.label} · ${player.position_main || '포지션 미정'}</span>
      </span>
      <${Icon} name="right" size=${18} class="roster-card__go" />
    </button>
  </li>`;
}

function InfoRow({ label, value }) {
  return html`<div class="info-row"><dt>${label}</dt><dd>${value || html`<span class="muted">—</span>`}</dd></div>`;
}

function usePhotoUrl(path) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    let alive = true;
    setUrl(null);
    if (path) backend.photoUrl(path).then((u) => alive && setUrl(u));
    return () => {
      alive = false;
    };
  }, [path]);
  return url;
}

function Profile({ player, serves, admin, onEdit }) {
  const g = schoolGrade(player.entry_year);
  const cls = classLabel(player);
  const gradeText = player.entry_year
    ? `${g.label}${cls && !cls.stale && !g.alumni ? ` ${cls.text}` : ''} (${player.entry_year}년 입학)`
    : null;
  const photo = usePhotoUrl(player.photo_path);
  const mine = liveServes(serves).filter((s) => s.player_id === player.id);
  const sum = summarize(mine);
  const inR = rateParts(sum.inRate);
  const hitR = rateParts(sum.hitRate);

  return html`<div class="profile">
    <div class="profile__hero">
      <div class="profile__jersey">
        ${photo
          ? html`<img class="profile__photo" src=${photo} alt=${`${player.name} 사진`} />`
          : html`<${Jersey} number=${player.number} name=${player.name} size=${150} selected />`}
      </div>
      <div class="profile__id">
        <p class="kicker">NO. ${player.number ?? '–'}</p>
        <h3 class="profile__name">${player.name}</h3>
        <div class="row row--wrap">
          ${player.position_main ? html`<span class="badge-pos">${player.position_main}</span>` : html`<span class="badge-pos badge-pos--sub">포지션 미정</span>`}
          ${player.position_sub ? html`<span class="badge-pos badge-pos--sub">부 ${player.position_sub}</span>` : null}
          <span class=${cx('chip', g.alumni ? 'chip--line' : 'chip--navy')}>${g.label}</span>
        </div>
      </div>
    </div>

    <dl class="info-grid">
      <${InfoRow} label="학년" value=${gradeText} />
      ${admin && cls?.stale
        ? html`<${InfoRow} label="반·번호" value=${html`<span>${cls.year}학년도 ${cls.text} <span class="chip chip--hit">새 반 입력 필요</span></span>`} />`
        : null}
      <${InfoRow} label="생년월일" value=${fmtDot(player.birth_date)} />
      <${InfoRow} label="키" value=${player.height_cm ? `${player.height_cm}cm` : null} />
      <${InfoRow} label="소속팀" value=${player.team_name} />
      <${InfoRow} label="데뷔" value=${player.debut_year ? `${player.debut_year}년` : null} />
      <${InfoRow} label="특기" value=${player.specialty} />
    </dl>

    <div class="profile__stats">
      <div class="section-title"><h3>서브 기록 (누적)</h3><span class="kicker">SERVE</span></div>
      ${sum.n
        ? html`<div class="profile__tiles">
            <${Tile} label="서브" value=${sum.n} unit="개" />
            <${Tile} label="성공률" value=${inR.value} unit=${inR.unit} sub=${`${sum.inCount}/${sum.n}`} accent="var(--ok)" />
            <${Tile} label="목적타" value=${hitR.value} unit=${hitR.unit} sub=${`${sum.hit}/${sum.n}`} accent="var(--team-orange)" />
          </div>
          <a class="btn btn--block" href=${`#/serve/stats?player=${encodeURIComponent(player.id)}`} onClick=${onLinkClick}>
            <${Icon} name="chart" /> 서브 통계 자세히 보기
          </a>`
        : html`<p class="muted small">아직 서브 기록이 없어요.</p>`}
    </div>

    <${TaggedPhotos} player=${player} />

    ${admin
      ? html`<div class="profile__admin">
          <button type="button" class="btn btn--primary btn--block btn--lg" onClick=${onEdit}><${Icon} name="edit" /> 프로필 수정</button>
        </div>`
      : null}
  </div>`;
}

const YEARS = (() => {
  const y = Number(todayKST().slice(0, 4));
  const list = [];
  for (let v = y + 1; v >= 2018; v -= 1) list.push(v);
  return list;
})();

function PlayerForm({ player, players, onDone, onCancel }) {
  const isNew = !player?.id;
  const [f, setF] = useState(() => ({
    name: player?.name || '',
    number: player?.number ?? '',
    entry_year: player?.entry_year ?? '',
    class_no: player?.class_year === currentSchoolYear() ? player?.class_no ?? '' : '',
    student_no: player?.class_year === currentSchoolYear() ? player?.student_no ?? '' : '',
    birth_date: player?.birth_date || '',
    height_cm: player?.height_cm ?? '',
    team_name: player?.team_name || CONFIG.TEAM_NAME,
    debut_year: player?.debut_year ?? '',
    specialty: player?.specialty || '',
    position_main: player?.position_main || '',
    position_sub: player?.position_sub || '',
  }));
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.currentTarget.value }));

  const dupNumber =
    f.number !== '' && players.some((p) => p.id !== player?.id && !p.deleted_at && String(p.number) === String(f.number));
  const gradePreview = f.entry_year ? schoolGrade(Number(f.entry_year)).label : '';

  async function submit(e) {
    e.preventDefault();
    setError('');
    const name = f.name.trim();
    if (!name) return setError('이름을 입력해 주세요.');
    if (name.length > 20) return setError('이름은 20자까지 쓸 수 있어요.');
    const num = f.number === '' ? null : Number(f.number);
    if (num != null && (!Number.isInteger(num) || num < 0 || num > 99)) return setError('등번호는 0~99 사이 숫자로 입력해 주세요.');
    const h = f.height_cm === '' ? null : Number(f.height_cm);
    if (h != null && (!Number.isFinite(h) || h < 100 || h > 230)) return setError('키는 100~230cm 사이로 입력해 주세요.');
    const classNo = f.class_no === '' ? null : Number(f.class_no);
    const studentNo = f.student_no === '' ? null : Number(f.student_no);
    if (classNo != null && (!Number.isInteger(classNo) || classNo < 1 || classNo > 30)) return setError('반은 1~30 사이 숫자로 입력해 주세요.');
    if (studentNo != null && (!Number.isInteger(studentNo) || studentNo < 1 || studentNo > 60)) return setError('번호는 1~60 사이 숫자로 입력해 주세요.');
    // 반을 비워 두면 예전 학년도 반 정보는 그대로 둔다
    const classFields =
      classNo != null || studentNo != null
        ? { class_year: currentSchoolYear(), class_no: classNo, student_no: studentNo }
        : { class_year: player?.class_year ?? null, class_no: player?.class_no ?? null, student_no: player?.student_no ?? null };
    const payload = {
      ...(player?.id ? { id: player.id } : {}),
      name,
      number: num,
      entry_year: f.entry_year === '' ? null : Number(f.entry_year),
      ...classFields,
      birth_date: f.birth_date || null,
      height_cm: h == null ? null : Math.round(h),
      team_name: f.team_name.trim() || CONFIG.TEAM_NAME,
      debut_year: f.debut_year === '' ? null : Number(f.debut_year),
      specialty: f.specialty.trim() || null,
      position_main: f.position_main || null,
      position_sub: f.position_sub || null,
      photo_path: player?.photo_path ?? null,
    };
    setBusy(true);
    try {
      let saved = await savePlayer(payload);
      if (file) {
        const blob = await shrinkImage(file, 900, 0.85);
        saved = await uploadPlayerPhoto(saved, blob);
      }
      toast(isNew ? `${name} 선수를 락커룸에 등록했어요.` : '프로필을 저장했어요.');
      onDone(saved);
    } catch (err) {
      setError(err.user ? err.message : `저장하지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요. (${err.message})`);
    } finally {
      setBusy(false);
    }
  }

  return html`<form class="form-grid" onSubmit=${submit} id="player-form" novalidate>
    ${error ? html`<p class="form-error" role="alert">${error}</p>` : null}
    <div class="form-grid form-grid--2">
      <label class="field">
        <span class="field__label">이름 *</span>
        <input class="input" value=${f.name} onInput=${set('name')} maxlength="20" required autocomplete="off" />
      </label>
      <label class="field">
        <span class="field__label">등번호 ${dupNumber ? html`<span class="field__hint" style="color:var(--miss)">다른 선수와 같아요</span>` : null}</span>
        <input class="input" type="number" inputmode="numeric" min="0" max="99" value=${f.number} onInput=${set('number')} />
      </label>
      <label class="field">
        <span class="field__label">입학년도 ${gradePreview ? html`<span class="field__hint">지금 ${gradePreview}</span>` : null}</span>
        <select class="select" value=${f.entry_year} onChange=${set('entry_year')}>
          <option value="">선택</option>
          ${YEARS.map((y) => html`<option value=${y}>${y}년</option>`)}
        </select>
      </label>
      <div class="form-grid form-grid--2 form-grid--tight">
        <label class="field">
          <span class="field__label">반 <span class="field__hint">${currentSchoolYear()}학년도</span></span>
          <input class="input" type="number" inputmode="numeric" min="1" max="30" value=${f.class_no} onInput=${set('class_no')} />
        </label>
        <label class="field">
          <span class="field__label">번호</span>
          <input class="input" type="number" inputmode="numeric" min="1" max="60" value=${f.student_no} onInput=${set('student_no')} />
        </label>
      </div>
      <label class="field">
        <span class="field__label">생년월일</span>
        <input class="input" type="date" value=${f.birth_date} onInput=${set('birth_date')} min="2005-01-01" max=${todayKST()} />
      </label>
      <label class="field">
        <span class="field__label">키 (cm)</span>
        <input class="input" type="number" inputmode="numeric" min="100" max="230" value=${f.height_cm} onInput=${set('height_cm')} />
      </label>
      <label class="field">
        <span class="field__label">데뷔</span>
        <select class="select" value=${f.debut_year} onChange=${set('debut_year')}>
          <option value="">선택</option>
          ${YEARS.map((y) => html`<option value=${y}>${y}년</option>`)}
        </select>
      </label>
      <label class="field">
        <span class="field__label">주 포지션</span>
        <select class="select" value=${f.position_main} onChange=${set('position_main')}>
          <option value="">미정</option>
          ${POSITIONS.map((p) => html`<option value=${p}>${p}</option>`)}
        </select>
      </label>
      <label class="field">
        <span class="field__label">부 포지션</span>
        <select class="select" value=${f.position_sub} onChange=${set('position_sub')}>
          <option value="">없음</option>
          ${POSITIONS.map((p) => html`<option value=${p}>${p}</option>`)}
        </select>
      </label>
    </div>
    <label class="field">
      <span class="field__label">소속팀</span>
      <input class="input" value=${f.team_name} onInput=${set('team_name')} maxlength="40" />
    </label>
    <label class="field">
      <span class="field__label">특기</span>
      <input class="input" value=${f.specialty} onInput=${set('specialty')} maxlength="60" placeholder="예) 플로터 서브, 빠른 토스" />
    </label>
    <label class="field">
      <span class="field__label">프로필 사진 <span class="field__hint">선택 · 올리면 자동으로 작게 줄여요</span></span>
      <input class="input input--file" type="file" accept="image/*" onChange=${(e) => setFile(e.currentTarget.files?.[0] || null)} />
    </label>
    <p class="muted small">몸무게는 기록하지 않아요. 학년은 입학년도로 자동 계산돼요(3월 1일에 올라가요).</p>
    <div class="row form-actions">
      <button type="button" class="btn btn--lg" onClick=${onCancel} disabled=${busy}>취소</button>
      <button type="submit" class="btn btn--primary btn--lg grow" disabled=${busy}>
        ${busy ? html`<${Icon} name="refresh" class="spin" />` : html`<${Icon} name="check" />`}
        ${isNew ? '락커룸에 등록' : '저장'}
      </button>
    </div>
  </form>`;
}

function PlayerSheet({ player, players, serves, admin, startEditing }) {
  const [editing, setEditing] = useState(Boolean(startEditing));
  const close = () => back('/locker');
  const title = !player ? '새 선수 등록' : editing ? '프로필 수정' : '선수 프로필';

  return html`<${Sheet} title=${title} onClose=${close}>
    ${editing || !player
      ? html`<${PlayerForm}
          player=${player}
          players=${players}
          onCancel=${() => (player ? setEditing(false) : close())}
          onDone=${(saved) => {
            if (!player) navigate(`/locker/${saved.id}`, { replace: true });
            setEditing(false);
          }}
        />
        ${player && admin
          ? html`<hr class="divider" />
            <button
              type="button"
              class="btn btn--ghost btn--block"
              onClick=${async () => {
                const retire = !player.deleted_at;
                const ok = window.confirm(
                  retire
                    ? `${player.name} 선수를 락커에서 내릴까요? 기록은 그대로 남고, 언제든 다시 걸 수 있어요.`
                    : `${player.name} 선수를 다시 락커에 걸까요?`,
                );
                if (!ok) return;
                await setPlayerRetired(player.id, retire);
                toast(retire ? '락커에서 내렸어요.' : '다시 락커에 걸었어요.');
                close();
              }}
            >
              ${player.deleted_at ? '다시 락커에 걸기' : '락커에서 내리기 (기록은 남아요)'}
            </button>`
          : null}`
      : html`<${Profile} player=${player} serves=${serves} admin=${admin} onEdit=${() => setEditing(true)} />`}
  </${Sheet}>`;
}

export function LockerPage({ route }) {
  const { players, serves, admin, coach, mediaReady } = useStore((s) => ({
    players: s.players,
    serves: s.serves,
    admin: isAdmin(s),
    coach: headCoach(s),
    mediaReady: s.mediaReady,
  }));
  const [tab, setTab] = useState('active');

  const withGrade = useMemo(
    () =>
      players
        .map((p) => ({ p, alumni: Boolean(schoolGrade(p.entry_year).alumni) }))
        .sort((a, b) => (a.p.number ?? 999) - (b.p.number ?? 999) || a.p.name.localeCompare(b.p.name, 'ko')),
    [players],
  );
  const active = withGrade.filter(({ p, alumni }) => !p.deleted_at && !alumni).map(({ p }) => p);
  const others = withGrade.filter(({ p, alumni }) => alumni || p.deleted_at).map(({ p }) => p);
  const shown = tab === 'active' ? active : others;

  const param = route.parts[1];
  const selected = param && param !== 'new' && param !== 'coach' ? players.find((p) => p.id === param) : null;
  const creating = param === 'new' && admin;
  const coachOpen = param === 'coach';
  const showCoach = Boolean(coach) || (admin && mediaReady); // 비어 있으면 감독님에게만 "채우기" 칸
  const open = (pl) => navigate(`/locker/${pl.id}`);
  const openCoach = () => navigate('/locker/coach');

  return html`<div class="locker-page">
    <${LockerScene}
      players=${active}
      selectedId=${selected?.id}
      onOpen=${open}
      coach=${coach}
      showCoach=${showCoach}
      coachSelected=${coachOpen}
      onCoach=${openCoach}
    />

    <section class="wrap roster" id="roster" tabindex="-1" aria-labelledby="roster-title">
      <div class="roster__head">
        <div>
          <p class="kicker">ROSTER</p>
          <h2 class="roster__title" id="roster-title">선수 명단</h2>
          <p class="muted small">유니폼이나 이름을 누르면 선수 프로필이 열려요.</p>
        </div>
        <div class="roster__tools">
          <${Segmented}
            label="선수 구분"
            value=${tab}
            onChange=${setTab}
            options=${[
              { id: 'active', label: `현역 ${active.length}` },
              { id: 'alumni', label: `졸업·휴식 ${others.length}` },
            ]}
          />
          ${admin ? html`<a class="btn btn--primary" href="#/locker/new" onClick=${onLinkClick}><${Icon} name="plus" /> 새 선수</a>` : null}
        </div>
      </div>
      ${shown.length || (tab === 'active' && showCoach)
        ? html`<ul class="roster__grid">
            ${tab === 'active' && showCoach ? html`<${CoachRosterCard} coach=${coach} onOpen=${openCoach} />` : null}
            ${shown.map((p) => html`<${RosterCard} key=${p.id} player=${p} onOpen=${open} />`)}
          </ul>`
        : html`<div class="card">
            <${Empty}
              icon="locker"
              title=${tab === 'active' ? '아직 락커가 비어 있어요' : '졸업하거나 쉬는 선수가 없어요'}
              text=${tab === 'active' ? '감독님이 선수를 등록하면 여기에 유니폼이 걸려요.' : '3학년이 졸업하거나 락커에서 내린 선수가 여기에 모여요.'}
            />
          </div>`}
    </section>

    ${selected
      ? html`<${PlayerSheet} key=${selected.id} player=${selected} players=${players} serves=${serves} admin=${admin} />`
      : null}
    ${creating ? html`<${PlayerSheet} key="new" player=${null} players=${players} serves=${serves} admin=${admin} startEditing />` : null}
    ${coachOpen ? html`<${CoachSheet} />` : null}
  </div>`;
}
