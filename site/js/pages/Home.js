// 홈: 성덕중학교 배구부 Since 2025 / 추억 사진 3분할 슬라이드 / 오늘의 출석부 / 결석 멘트 / 오늘의 서브
import { useEffect, useMemo, useState } from 'preact/hooks';
import { html, cx } from '../lib/html.js';
import { Icon } from '../ui/icons.js';
import { Jersey, JerseyChip } from '../ui/Jersey.js';
import { Sheet, Tile, rateParts } from '../ui/common.js';
import { useStore, canRecord, saveAttendanceDay, toast } from '../data/store.js';
import { absenceMessages, summarize, liveServes, trainingDays } from '../data/stats.js';
import { addDays, daysBetween, fmtKoDate, todayKST } from '../lib/dates.js';
import { CONFIG } from '../config.js';
import { onLinkClick } from '../lib/router.js';
import { CoverBar, CoverCaption, Court3D, EnterButton } from '../ui/Cover.js';
import { useStarredPhotos } from './Photos.js';

function HomeCover({ playerCount, sessions }) {
  const t = CONFIG.TOURNAMENT;
  const dday = t?.date ? daysBetween(todayKST(), t.date) : null;
  return html`<section class="cover cover--home" aria-label="홈 표지">
    <div class="cover__bg" aria-hidden="true"></div>
    <${CoverBar} />
    <div class="cover__art" aria-hidden="true">
      <${Court3D} />
      <div class="cover__emblem">
        <span class="cover__emblem-shadow"></span>
        <img class="cover__logo" src="./assets/team-logo.png" alt="" width="220" height="178" decoding="async" />
      </div>
    </div>
    <div class="cover__lead">
      <p class="slogan"><span class="slogan__a">ONE TEAM.</span><span class="slogan__b">ONE COURT.</span></p>
      <p class="cover__team"><b>${CONFIG.TEAM_NAME}</b><span class="num">SINCE ${CONFIG.SINCE}</span></p>
      <p class="cover__facts">
        선수 <b class="num">${playerCount}</b>명${sessions > 0 ? html` · 훈련 <b class="num">${sessions}</b>번` : null}
        ${dday != null && dday >= 0 ? html` · <b class="num">D-${dday === 0 ? 'DAY' : dday}</b> ${t.name}` : null}
      </p>
    </div>
    <div class="cover__foot">
      <${CoverCaption} kicker="OUR HOME COURT" title="홈" sub="다시 모여, 함께 뛰는 곳." />
      <${EnterButton} target="home-main" />
    </div>
  </section>`;
}

/* 사진이 아직 없을 때 보여줄 그림 (가짜 사진을 쓰지 않는다) */
const PLACEHOLDER_ART = ['ball', 'net', 'jersey', 'court', 'ball', 'jersey'];
function PlaceholderArt({ kind, n }) {
  if (kind === 'jersey') {
    return html`<div class=${cx('memory-ph', `memory-ph--${n % 3}`)}>
      <${Jersey} number=${n + 1} size=${120} detail />
      <span class="memory-ph__text">추억 사진 ${n + 1}</span>
    </div>`;
  }
  return html`<div class=${cx('memory-ph', `memory-ph--${n % 3}`)}>
    <svg viewBox="0 0 120 150" aria-hidden="true">
      ${kind === 'ball'
        ? html`<use href="#volleyball" x="25" y="40" width="70" height="70" opacity="0.95" />`
        : kind === 'net'
          ? html`<g stroke="#fff" stroke-opacity="0.6" stroke-width="2" fill="none">
              ${[0, 1, 2, 3, 4].map((i) => html`<line x1="10" x2="110" y1=${50 + i * 12} y2=${50 + i * 12} />`)}
              ${[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => html`<line y1="50" y2="98" x1=${10 + i * 12.5} x2=${10 + i * 12.5} />`)}
              <rect x="8" y="44" width="104" height="7" fill="#fff" fill-opacity="0.9" stroke="none" />
            </g>`
          : kind === 'court'
            ? html`<g stroke="#fff" stroke-width="2.5" fill="none" opacity="0.75">
                <rect x="22" y="22" width="76" height="106" />
                <line x1="22" y1="75" x2="98" y2="75" stroke-width="4" />
                <line x1="22" y1="57" x2="98" y2="57" />
                <line x1="22" y1="93" x2="98" y2="93" />
              </g>`
            : null}
    </svg>
    <span class="memory-ph__text">추억 사진 ${n + 1}</span>
  </div>`;
}

/** 추억 사진 3분할 슬라이드: 3초마다 한 칸씩 넘어간다 */
function MemoryStrip({ photos }) {
  const items = photos.length ? photos : PLACEHOLDER_ART.map((kind, n) => ({ id: `ph-${n}`, kind, n }));
  const total = items.length;
  const loop = [...items, ...items.slice(0, 3)];
  const [index, setIndex] = useState(0);
  const [animate, setAnimate] = useState(true);
  const [paused, setPaused] = useState(false);
  const reduced = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches, []);

  useEffect(() => {
    if (paused || total <= 3) return undefined;
    const id = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      setAnimate(true);
      setIndex((i) => i + 1);
    }, 3000);
    return () => clearInterval(id);
  }, [paused, total]);

  function onEnd() {
    if (index >= total) {
      setAnimate(false);
      setIndex(0);
    }
  }

  return html`<section class="memories card reveal" style="--i:5" aria-roledescription="슬라이드" aria-label="추억 사진"
    onMouseEnter=${() => setPaused(true)} onMouseLeave=${() => setPaused(false)}>
    <div class="memories__head">
      <div>
        <p class="kicker">MEMORIES</p>
        <h2 class="memories__title">우리의 추억</h2>
      </div>
      <button type="button" class="btn btn--ghost btn--sm" onClick=${() => setPaused((p) => !p)} aria-pressed=${String(paused)}>
        ${paused ? '다시 넘기기' : '멈추기'}
      </button>
    </div>
    <div class="memories__viewport">
      <div
        class=${cx('memories__track', animate && !reduced && 'is-animated')}
        style=${`transform: translate3d(${-(100 / 3) * index}%, 0, 0)`}
        onTransitionEnd=${onEnd}
      >
        ${loop.map(
          (p, i) => html`<figure class="memory" key=${`${p.id}-${i}`}>
            ${p.url
              ? html`<img src=${p.url} alt=${p.caption || '추억 사진'} loading="lazy" decoding="async" />`
              : html`<${PlaceholderArt} kind=${p.kind} n=${p.n} />`}
          </figure>`,
        )}
      </div>
    </div>
    ${!photos.length
      ? html`<p class="memories__note"><${Icon} name="camera" size=${16} /> 포토존에서 감독님이 ⭐ 표시한 사진이 이 자리에 3초마다 넘어가요.</p>`
      : null}
  </section>`;
}

function AttendanceSheet({ players, attendance, onClose }) {
  const today = todayKST();
  const [date, setDate] = useState(today);
  const initial = useMemo(() => {
    const rows = attendance.filter((a) => a.practice_date === date);
    if (!rows.length) return new Set();
    return new Set(rows.filter((a) => a.present).map((a) => a.player_id));
  }, [date]);
  const [present, setPresent] = useState(initial);
  useEffect(() => setPresent(initial), [initial]);

  const toggle = (id) =>
    setPresent((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  function save() {
    saveAttendanceDay(date, present);
    toast(`${fmtKoDate(date)} 출석 ${present.size}명 저장 중이에요.`);
    onClose();
  }

  return html`<${Sheet}
    title="출석 체크"
    onClose=${onClose}
    footer=${html`
      <button type="button" class="btn btn--lg" onClick=${onClose}>취소</button>
      <button type="button" class="btn btn--primary btn--lg grow" onClick=${save}>
        <${Icon} name="check" /> 참가 ${present.size}명 저장
      </button>`}
  >
    <div class="att-sheet__bar">
      <div class="stepper">
        <button type="button" aria-label="전날" onClick=${() => setDate((d) => addDays(d, -1))}><${Icon} name="left" /></button>
        <span class="stepper__label">${date === today ? `오늘 · ${fmtKoDate(date)}` : fmtKoDate(date)}</span>
        <button type="button" aria-label="다음날" disabled=${date >= today} onClick=${() => setDate((d) => addDays(d, 1))}><${Icon} name="right" /></button>
      </div>
      <div class="row">
        <button type="button" class="btn btn--sm" onClick=${() => setPresent(new Set(players.map((p) => p.id)))}>모두 참가</button>
        <button type="button" class="btn btn--sm btn--ghost" onClick=${() => setPresent(new Set())}>모두 해제</button>
      </div>
    </div>
    <p class="muted small att-sheet__hint">훈련에 나온 선수를 눌러 주세요. 형광 테두리가 참가예요.</p>
    <div class="att-sheet__grid">
      ${players.map(
        (p) => html`<${JerseyChip} key=${p.id} player=${p} size=${52} selected=${present.has(p.id)} onClick=${() => toggle(p.id)} />`,
      )}
    </div>
  </${Sheet}>`;
}

function AttendanceCard({ players, attendance }) {
  const today = todayKST();
  const [open, setOpen] = useState(false);
  const recorder = useStore((s) => canRecord(s));
  const todays = attendance.filter((a) => a.practice_date === today);
  const presentIds = new Set(todays.filter((a) => a.present).map((a) => a.player_id));
  const present = players.filter((p) => presentIds.has(p.id));
  const absent = players.filter((p) => todays.some((a) => a.player_id === p.id && !a.present));
  const messages = absenceMessages(players, attendance, today);
  const pending = todays.some((a) => a._sync === 'pending');

  return html`<section class="card card--pad attendance reveal stripe-top" style="--i:6" aria-labelledby="att-title">
    <div class="card__head">
      <div>
        <p class="kicker">TODAY'S ROLL CALL</p>
        <h2 class="card__title" id="att-title">오늘의 출석부</h2>
        <p class="card__sub">${fmtKoDate(today)}${pending ? ' · 저장 중' : ''}</p>
      </div>
      ${todays.length
        ? html`<span class="attendance__count"><b class="num">${present.length}</b><span>/ ${players.length}명</span></span>`
        : null}
    </div>

    ${todays.length
      ? html`<ul class="attendance__list">
          ${present.map(
            (p) => html`<li key=${p.id}><${Jersey} number=${p.number} name=${p.name} size=${38} /><span>${p.name}</span></li>`,
          )}
        </ul>
        ${absent.length
          ? html`<p class="attendance__absent"><b>오늘 결석</b> ${absent.map((p) => p.name).join(', ')}</p>`
          : null}`
      : html`<div class="attendance__empty">
          <${Icon} name="calendar" size=${28} />
          <p>아직 오늘 출석 체크 전이에요.</p>
        </div>`}

    ${recorder
      ? html`<button type="button" class="btn btn--primary btn--block attendance__btn" onClick=${() => setOpen(true)}>
          <${Icon} name="check" /> ${todays.length ? '출석 수정' : '출석 체크'}
        </button>`
      : null}

    ${messages.length
      ? html`<div class="miss-list" aria-label="결석 알림">
          ${messages.map(
            (m) => html`<div key=${m.player.id} class=${cx('miss', `miss--${m.level}`)}>
              <${Jersey} number=${m.player.number} size=${34} dim />
              <p class="miss__bubble">${m.text}</p>
            </div>`,
          )}
        </div>`
      : null}

    ${open ? html`<${AttendanceSheet} players=${players} attendance=${attendance} onClose=${() => setOpen(false)} />` : null}
  </section>`;
}

function TodayServes({ players, serves }) {
  const today = todayKST();
  const list = liveServes(serves).filter((s) => s.practice_date === today);
  const sum = summarize(list);
  const recorder = useStore((s) => canRecord(s));
  // 오늘 목적타왕 (3개 이상 친 선수 중 적중률 1위)
  let king = null;
  for (const p of players) {
    const mine = list.filter((s) => s.player_id === p.id);
    if (mine.length < 3) continue;
    const ps = summarize(mine);
    if (!king || ps.hitRate > king.hitRate || (ps.hitRate === king.hitRate && ps.n > king.n)) king = { player: p, ...ps };
  }
  const inR = rateParts(sum.inRate);
  const hitR = rateParts(sum.hitRate);

  return html`<section class="card card--pad today reveal" style="--i:7" aria-labelledby="today-title">
    <div class="card__head">
      <div>
        <p class="kicker">TODAY'S SERVE</p>
        <h2 class="card__title" id="today-title">오늘의 서브</h2>
      </div>
      <a class="btn btn--sm" href=${recorder ? '#/serve' : '#/serve/stats'} onClick=${onLinkClick}>
        ${recorder ? '기록하러 가기' : '통계 보기'} <${Icon} name="right" size=${16} />
      </a>
    </div>
    ${sum.n
      ? html`<div class="today__tiles">
            <${Tile} label="서브" value=${sum.n} unit="개" sub=${`선수 ${new Set(list.map((s) => s.player_id)).size}명`} />
            <${Tile} label="서브 성공률" value=${inR.value} unit=${inR.unit} sub=${`${sum.inCount}/${sum.n}`} accent="var(--ok)" />
            <${Tile} label="목적타 성공률" value=${hitR.value} unit=${hitR.unit} sub=${`${sum.hit}/${sum.n}`} accent="var(--team-orange)" />
          </div>
          ${king
            ? html`<div class="king">
                <${Jersey} number=${king.player.number} size=${44} selected />
                <div>
                  <p class="kicker">오늘의 목적타왕</p>
                  <p class="king__name">${king.player.name} <span class="num">${king.hit}/${king.n}</span></p>
                </div>
                <${Icon} name="flame" size=${26} class="king__icon" />
              </div>`
            : null}`
      : html`<p class="muted today__empty">오늘은 아직 서브 기록이 없어요.</p>`}
  </section>`;
}

export function HomePage() {
  const { players, attendance, serves } = useStore((s) => ({ players: s.players, attendance: s.attendance, serves: s.serves }));
  const active = players.filter((p) => !p.deleted_at);
  const starred = useStarredPhotos();
  const sessions = trainingDays(attendance).length;
  return html`<div class="home">
    <${HomeCover} playerCount=${active.length} sessions=${sessions} />
    <div class="wrap home__wrap" id="home-main" tabindex="-1">
      <div class="home__grid">
        <${MemoryStrip} photos=${starred} />
        <${AttendanceCard} players=${active} attendance=${attendance} />
        <${TodayServes} players=${active} serves=${serves} />
      </div>
    </div>
  </div>`;
}
