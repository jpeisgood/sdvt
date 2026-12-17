// 감독 락커: 락커룸 맨 앞 칸. 유니폼 대신 호루라기 달린 코치 재킷이 걸려 있고,
// 누르면 감독님 사진·이름·한마디가 나온다. 사진과 한마디는 감독님만 고친다.
import { useEffect, useState } from 'preact/hooks';
import { html, cx } from '../lib/html.js';
import { Icon } from '../ui/icons.js';
import { Sheet } from '../ui/common.js';
import { useStore, isAdmin, backend, toast } from '../data/store.js';
import { headCoach, saveCoach } from '../data/media.js';
import { back } from '../lib/router.js';

export const COACH_MESSAGE_MAX = 40;

/** 코치 재킷 (남색, 주황 지퍼와 소매 줄, 목에 건 호루라기) */
let jacketSeq = 0;
export function CoachJacket({ size = 96, className = '' }) {
  const [gid] = useState(() => `cj${(jacketSeq += 1)}`);
  return html`<svg class=${cx('jersey coach-jacket', className)} width=${size} height=${Math.round(size * 1.08)} viewBox="0 0 120 130" aria-hidden="true">
    <defs>
      <linearGradient id=${`${gid}b`} x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="#0B1B45" />
        <stop offset="0.35" stop-color="#1A3A82" />
        <stop offset="0.65" stop-color="#1A3A82" />
        <stop offset="1" stop-color="#0B1B45" />
      </linearGradient>
    </defs>
    <path d="M38 14 L50 8 Q60 16 70 8 L82 14 L108 34 L98 58 L88 50 L88 122 Q60 128 32 122 L32 50 L22 58 L12 34 Z" fill=${`url(#${gid}b)`} stroke="#F1F5FB" stroke-width="2.4" stroke-linejoin="round" />
    <path d="M32 50 L32 122 M88 50 L88 122" stroke="#0A1638" stroke-width="5" opacity="0.55" />
    <path d="M14 38 L23 55 M106 38 L97 55" stroke="#FF7A1A" stroke-width="4" stroke-linecap="round" />
    <path d="M50 8 Q60 22 70 8 L66 30 L60 36 L54 30 Z" fill="#F1F5FB" stroke="#F1F5FB" stroke-width="1.4" stroke-linejoin="round" />
    <path d="M53 12 Q60 20 67 12 L64 28 L60 32 L56 28 Z" fill="#0A1C4A" />
    <path d="M60 36 V124" stroke="#FF7A1A" stroke-width="3.4" />
    <circle cx="45" cy="56" r="6.5" fill="#FF7A1A" />
    <text x="45" y="58.6" text-anchor="middle" font-family="Oswald, sans-serif" font-weight="700" font-size="7" fill="#0A1C4A">SD</text>
    <text x="75" y="59" text-anchor="middle" font-family="Oswald, sans-serif" font-weight="700" font-size="10.5" letter-spacing="0.6" fill="#FF7A1A">COACH</text>
    <path d="M54 30 Q50 58 52 78 M66 30 Q70 54 66 72" fill="none" stroke="#E6ECF5" stroke-width="1.8" />
    <g transform="translate(48 74) rotate(-12)">
      <rect x="0" y="2" width="18" height="10" rx="5" fill="#E9EEF6" stroke="#3E4A63" stroke-width="1.2" />
      <rect x="14" y="0" width="10" height="5.5" rx="1.6" fill="#E9EEF6" stroke="#3E4A63" stroke-width="1.2" />
      <circle cx="6.5" cy="7" r="2.2" fill="#3E4A63" />
    </g>
  </svg>`;
}

/** 비공개 저장소의 사진 주소 */
export function useStaffPhoto(path) {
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

/** 락커룸 장면의 맨 앞 칸 */
export function CoachLocker({ coach, selected, onOpen }) {
  const label = coach ? `감독 ${coach.name}. 감독 락커 열기` : '감독 락커 채우기';
  return html`<button
    type="button"
    class=${cx('lr-locker lr-locker--coach', selected && 'is-selected', !coach && 'is-empty')}
    style="--i:0"
    aria-pressed=${selected ? 'true' : 'false'}
    onClick=${onOpen}
    aria-label=${label}
  >
    <span class="lr-locker__tag" aria-hidden="true">감독</span>
    <span class="lr-locker__box">
      <span class="lr-locker__led" aria-hidden="true"></span>
      <span class="lr-locker__hang">
        <svg class="lr-locker__hanger" viewBox="0 0 120 40" aria-hidden="true">
          <path d="M60 2a6 6 0 1 1 6 6c-3 0-6 2-6 6v4" fill="none" stroke="#8F9CB5" stroke-width="3.2" stroke-linecap="round" />
          <path d="M60 18 12 35h96Z" fill="none" stroke="#5F6D88" stroke-width="4" stroke-linejoin="round" />
        </svg>
        <${CoachJacket} size=${96} />
      </span>
      <span class="lr-locker__dark" aria-hidden="true"></span>
    </span>
    <span class="lr-locker__plate">${coach ? coach.name : '채우기'}</span>
  </button>`;
}

/** 표지 아래 명단의 감독 카드 */
export function CoachRosterCard({ coach, onOpen }) {
  return html`<li class="roster__coach">
    <button type="button" class="roster-card roster-card--coach" onClick=${onOpen} aria-label=${coach ? `감독 ${coach.name} 락커 열기` : '감독 락커 채우기'}>
      <span class="roster-card__jersey"><${CoachJacket} size=${50} /></span>
      <span class="roster-card__text">
        <span class="roster-card__name"><span class="chip chip--coach">감독</span>${coach ? coach.name : '감독 락커가 비어 있어요'}</span>
        <span class="roster-card__meta">${coach?.message ? `“${coach.message}”` : coach ? '한마디가 아직 없어요' : '눌러서 사진과 한마디를 채워 주세요'}</span>
      </span>
      <${Icon} name="right" size=${18} class="roster-card__go" />
    </button>
  </li>`;
}

/** 감독 락커를 열면 보이는 카드 */
export function CoachProfile({ coach, admin, onEdit }) {
  const photo = useStaffPhoto(coach?.photo_path);
  return html`<div class="profile coach-profile">
    <div class="profile__hero coach-profile__hero">
      <div class="profile__jersey">
        ${photo
          ? html`<img class="profile__photo coach-profile__photo" src=${photo} alt=${`${coach.name} 감독님 사진`} />`
          : html`<${CoachJacket} size=${130} />`}
      </div>
      <div class="profile__id">
        <p class="kicker">HEAD COACH</p>
        <h3 class="profile__name">${coach?.name || '감독님'}</h3>
        <div class="row row--wrap"><span class="chip chip--coach">감독</span></div>
      </div>
    </div>
    <figure class="coach-profile__say">
      <figcaption class="muted small">감독님 한마디</figcaption>
      <blockquote>${coach?.message ? `“${coach.message}”` : html`<span class="muted">아직 한마디가 없어요.</span>`}</blockquote>
    </figure>
    ${admin
      ? html`<div class="profile__admin">
          <button type="button" class="btn btn--primary btn--block btn--lg" onClick=${onEdit}><${Icon} name="edit" /> 사진·한마디 고치기</button>
        </div>`
      : null}
  </div>`;
}

/** 감독 락커 고치기 (감독님만): 이름, 한마디(40자), 사진 */
export function CoachForm({ coach, onDone, onCancel }) {
  const [name, setName] = useState(coach?.name || '');
  const [message, setMessage] = useState(coach?.message || '');
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const current = useStaffPhoto(coach?.photo_path);

  useEffect(() => {
    if (!file) {
      setPreview(null);
      return undefined;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  async function submit(e) {
    e.preventDefault();
    setError('');
    if (!name.trim()) return setError('이름을 적어 주세요.');
    if (message.trim().length > COACH_MESSAGE_MAX) return setError(`한마디는 ${COACH_MESSAGE_MAX}자까지 쓸 수 있어요.`);
    setBusy(true);
    try {
      const saved = await saveCoach({ name, message }, file);
      if (!saved) return;
      toast('감독 락커를 저장했어요.');
      onDone?.(saved);
    } catch (err) {
      setError(err.user ? err.message : `저장하지 못했어요. 인터넷 연결을 확인하고 다시 해 주세요. (${err.message})`);
    } finally {
      setBusy(false);
    }
  }

  const shown = preview || current;
  return html`<form class="form-grid coach-form" onSubmit=${submit} novalidate>
    ${error ? html`<p class="form-error" role="alert">${error}</p>` : null}
    <div class="coach-form__photo">
      <span class="coach-form__frame">
        ${shown ? html`<img src=${shown} alt="감독님 사진 미리보기" />` : html`<${CoachJacket} size=${64} />`}
      </span>
      <label class="field grow">
        <span class="field__label">사진 <span class="field__hint">선택 · 올리면 자동으로 작게 줄여요</span></span>
        <input class="input input--file" type="file" accept="image/*" onChange=${(e) => setFile(e.currentTarget.files?.[0] || null)} />
      </label>
    </div>
    <label class="field">
      <span class="field__label">이름 *</span>
      <input class="input" value=${name} onInput=${(e) => setName(e.currentTarget.value)} maxlength="20" required autocomplete="off" />
    </label>
    <label class="field">
      <span class="field__label">한마디 <span class=${cx('field__hint', message.length > COACH_MESSAGE_MAX && 'is-over')}>${message.length} / ${COACH_MESSAGE_MAX}자</span></span>
      <textarea class="input coach-form__say" rows="2" maxlength=${COACH_MESSAGE_MAX} value=${message} onInput=${(e) => setMessage(e.currentTarget.value)} placeholder="예) 끝까지 공을 보는 팀이 이긴다."></textarea>
    </label>
    <div class="row form-actions">
      ${onCancel ? html`<button type="button" class="btn btn--lg" onClick=${onCancel} disabled=${busy}>취소</button>` : null}
      <button type="submit" class="btn btn--primary btn--lg grow" disabled=${busy}>
        ${busy ? html`<${Icon} name="refresh" class="spin" />` : html`<${Icon} name="check" />`} 저장
      </button>
    </div>
  </form>`;
}

/** 락커룸에서 감독 락커를 열었을 때 (#/locker/coach) */
export function CoachSheet() {
  const { coach, admin, ready } = useStore((s) => ({ coach: headCoach(s), admin: isAdmin(s), ready: s.mediaReady }));
  const [editing, setEditing] = useState(!coach && admin);
  const close = () => back('/locker');
  return html`<${Sheet} title=${editing ? '감독 락커 고치기' : '감독 락커'} onClose=${close}>
    ${!ready
      ? html`<p class="muted">감독 락커 표가 아직 없어요. ${admin ? 'README의 "10단계. 감독 락커·영상 분석 표 추가"를 먼저 해 주세요.' : '감독님이 준비를 마치면 열려요.'}</p>`
      : editing && admin
        ? html`<${CoachForm} coach=${coach} onDone=${() => setEditing(false)} onCancel=${() => (coach ? setEditing(false) : close())} />`
        : html`<${CoachProfile} coach=${coach} admin=${admin} onEdit=${() => setEditing(true)} />`}
  </${Sheet}>`;
}

/** 팀 관리 화면의 감독 락커 칸 */
export function CoachAdminCard() {
  const { coach, ready } = useStore((s) => ({ coach: headCoach(s), ready: s.mediaReady }));
  const [key, setKey] = useState(0);
  return html`<section class="card card--pad admin-card" aria-labelledby="coach-title">
    <div class="card__head">
      <h2 class="card__title" id="coach-title"><${Icon} name="whistle" /> 감독 락커</h2>
      <a class="btn btn--sm btn--ghost" href="#/locker/coach">락커룸에서 보기</a>
    </div>
    ${ready
      ? html`<p class="muted small">락커룸 맨 앞 칸에 걸려요. 팀원 모두 볼 수 있어요.</p>
          <${CoachForm} key=${`${coach?.id || 'new'}-${key}`} coach=${coach} onDone=${() => setKey((k) => k + 1)} />`
      : html`<p class="muted small">감독 락커 표가 아직 없어요. README의 "10단계. 감독 락커·영상 분석 표 추가"를 먼저 해 주세요.</p>`}
  </section>`;
}
