// 앱 틀: 좌측 메뉴, 휴대폰 상단 바, 화면 전환 무대
import { useEffect, useRef, useState } from 'preact/hooks';
import { html, cx } from '../lib/html.js';
import { Icon } from './icons.js';
import { SyncStatus } from './common.js';
import { getRoute, subscribe as onRoute, onLinkClick } from '../lib/router.js';
import { useStore, roleOf, setDemoRole, setDemoDataset, signOut } from '../data/store.js';
import { ROLE_LABEL, CONFIG } from '../config.js';

export const NAV = [
  { key: 'home', href: '#/', label: '홈', icon: 'home', kicker: 'HOME' },
  { key: 'locker', href: '#/locker', label: '락커룸', icon: 'locker', kicker: 'LOCKER ROOM' },
  { group: 'TRAINING' },
  { key: 'serve', href: '#/serve', label: '서브', icon: 'ball', kicker: 'SERVE LAB', sub: true },
  { key: 'receive', href: '#/receive', label: '리시브·토스·공격', rail: '리시브', icon: 'receive', kicker: 'RECEIVE · SET · ATTACK', sub: true, soon: '2단계' },
  { group: 'TEAM' },
  { key: 'match', href: '#/match', label: '친선경기', icon: 'scoreboard', kicker: 'FRIENDLY MATCH', soon: '3단계' },
  { key: 'feedback', href: '#/feedback', label: '피드백존', icon: 'chat', kicker: 'FEEDBACK ZONE', soon: '4단계' },
  { key: 'photos', href: '#/photos', label: '포토존', icon: 'camera', kicker: 'PHOTO ZONE', soon: '4단계' },
  { key: 'tournament', href: '#/tournament', label: '스포츠클럽대회', rail: '대회', icon: 'trophy', kicker: 'TOURNAMENT', soon: '5단계' },
  { key: 'admin', href: '#/admin', label: '팀 관리', icon: 'shield', kicker: 'TEAM ADMIN', adminOnly: true },
];

export const navItem = (key) => NAV.find((n) => n.key === key) || NAV[0];

function CourtLines() {
  // 메뉴 바닥의 코트 라인 장식
  return html`<svg class="sidebar__lines" viewBox="0 0 300 260" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
    <g fill="none" stroke="#fff" stroke-width="3">
      <rect x="30" y="30" width="240" height="240" />
      <line x1="30" y1="110" x2="270" y2="110" />
      <line x1="150" y1="30" x2="150" y2="270" stroke-dasharray="8 10" stroke-width="2" />
      <circle cx="150" cy="190" r="34" />
    </g>
  </svg>`;
}

function Sidebar({ open, routeKey, onNavigate }) {
  const { mode, demoRole, demo, profile, role } = useStore((s) => ({
    mode: s.mode,
    demoRole: s.demoRole,
    demo: s.demo,
    profile: s.auth.profile,
    role: roleOf(s),
  }));
  const items = NAV.filter((n) => !n.adminOnly || role === 'admin');

  return html`<aside class=${cx('sidebar', open && 'is-open')} aria-label="메뉴">
    <${CourtLines} />
    <div class="sidebar__scroll">
      <a class="brand" href="#/" onClick=${(e) => { onLinkClick(e); onNavigate(); }} aria-label="SDVT 홈">
        <img class="brand__logo" src="./assets/team-logo.png" alt="" width="52" height="42" />
        <span class="brand__text">
          <span class="brand__name">SDVT</span>
          <span class="brand__sub">${CONFIG.TEAM_NAME_EN}</span>
        </span>
      </a>
      <nav class="nav">
        ${items.map((n, i) =>
          n.group
            ? html`<p class="nav__group" key=${`g${i}`}>${n.group}</p>`
            : html`<a
                key=${n.key}
                href=${n.href}
                class=${cx('nav-item', n.sub && 'nav-item--sub', routeKey === n.key && 'is-active')}
                aria-current=${routeKey === n.key ? 'page' : undefined}
                onClick=${(e) => { onLinkClick(e); onNavigate(); }}
              >
                <span class="nav-item__icon"><${Icon} name=${n.icon} /></span>
                <span class="nav-item__label">${n.rail
                  ? html`<span class="nav-item__full">${n.label}</span><span class="nav-item__short" aria-hidden="true">${n.rail}</span>`
                  : n.label}</span>
                ${n.soon ? html`<span class="nav-item__badge">${n.soon}</span>` : null}
              </a>`,
        )}
      </nav>
    </div>
    <div class="sidebar__foot">
      ${mode === 'demo'
        ? html`<div class="demo-card">
            ${demo.dataset === 'roster'
              ? html`<b>미리보기</b> · 우리 팀 명단으로 화면을 봐요. 기록은 비어 있고, 새로 남긴 기록도 저장되지 않아요.`
              : html`<b>샘플 기록</b> · 가짜 이름과 기록으로 화면만 미리 봐요. 저장되지 않아요.`}
            ${demo.hasRoster
              ? html`<div class="demo-card__roles" role="group" aria-label="미리 볼 자료">
                  <button type="button" aria-pressed=${String(demo.dataset === 'roster')} onClick=${() => setDemoDataset('roster')}>우리 팀 명단</button>
                  <button type="button" aria-pressed=${String(demo.dataset === 'sample')} onClick=${() => setDemoDataset('sample')}>샘플 기록</button>
                </div>`
              : null}
            <div class="demo-card__roles" role="group" aria-label="미리 볼 권한">
              ${['admin', 'recorder', 'member'].map(
                (r) => html`<button type="button" aria-pressed=${String(demoRole === r)} onClick=${() => setDemoRole(r)}>${ROLE_LABEL[r]}</button>`,
              )}
            </div>
            <a class="demo-card__link" href="#/login" onClick=${(e) => { onLinkClick(e); onNavigate(); }}>로그인·가입 화면 보기 →</a>
          </div>`
        : null}
      <${SyncStatus} />
      <div class="me">
        <span class="me__avatar"><${Icon} name="user" size=${20} /></span>
        <span class="me__text">
          <span class="me__name">${profile?.display_name || '—'}</span>
          <span class="me__role">${ROLE_LABEL[role] || ''}${mode === 'demo' ? ' (미리보기)' : ''}</span>
        </span>
        ${mode === 'live'
          ? html`<button type="button" class="me__out" aria-label="로그아웃" title="로그아웃" onClick=${signOut}><${Icon} name="logout" /></button>`
          : null}
      </div>
    </div>
  </aside>`;
}

function Topbar({ routeKey, onMenu }) {
  const { mode, dataset } = useStore((s) => ({ mode: s.mode, dataset: s.demo.dataset }));
  const item = navItem(routeKey);
  return html`<header class="topbar">
    <button type="button" class="topbar__btn" aria-label="메뉴 열기" onClick=${onMenu}><${Icon} name="menu" /></button>
    <div class="topbar__title">
      <img class="topbar__logo" src="./assets/team-logo.png" alt="" width="30" height="24" />
      <span class="topbar__label">
        <span class="topbar__kicker">${item.kicker}</span>
        <span class="topbar__name">${routeKey === 'home' ? 'SDVT' : item.label}</span>
      </span>
    </div>
    ${mode === 'demo' ? html`<span class="topbar__chip">${dataset === 'sample' ? '샘플' : '미리보기'}</span>` : null}
    <${SyncStatus} compact />
  </header>`;
}

const DURATION = 480;
let layerSeq = 1;

/** 화면 전환 무대: 새 화면은 오른쪽에서 들어오고, 뒤로 가면 반대로 */
function Stage({ renderPage, screenKey }) {
  const [layers, setLayers] = useState(() => [{ id: layerSeq, route: getRoute(), phase: 'idle', dir: 'none' }]);
  const token = useRef(0);

  useEffect(
    () =>
      onRoute((route, dir) => {
        const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        setLayers((prev) => {
          const top = prev[prev.length - 1];
          if (screenKey(top.route) === screenKey(route)) {
            return [...prev.slice(0, -1), { ...top, route }];
          }
          layerSeq += 1;
          if (dir === 'none') return [{ id: layerSeq, route, phase: 'idle', dir: 'none' }];
          const t = ++token.current;
          setTimeout(() => {
            if (token.current !== t) return;
            setLayers((ls) => ls.filter((l) => l.phase !== 'exit').map((l) => ({ ...l, phase: 'idle' })));
          }, reduced ? 200 : DURATION + 60);
          return [{ ...top, phase: 'exit', dir }, { id: layerSeq, route, phase: 'enter', dir }];
        });
      }),
    [],
  );

  return html`<main class="stage" id="main">
    ${layers.map(
      (l) => html`<${PageLayer} key=${l.id} layer=${l} renderPage=${renderPage} />`,
    )}
  </main>`;
}

function PageLayer({ layer, renderPage }) {
  const ref = useRef(null);
  useEffect(() => {
    if (layer.phase === 'enter') ref.current?.focus({ preventScroll: true });
  }, []);
  return html`<section
    ref=${ref}
    tabindex="-1"
    class=${cx('page', layer.phase !== 'idle' && `is-${layer.phase}`, layer.dir !== 'none' && layer.dir)}
    inert=${layer.phase === 'exit' ? true : undefined}
    data-page=${layer.route.key}
  >
    ${renderPage(layer.route)}
  </section>`;
}

export function Shell({ renderPage, screenKey = (r) => r.key }) {
  const [route, setRoute] = useState(getRoute());
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => onRoute((r) => { setRoute(r); setMenuOpen(false); }), []);
  useEffect(() => {
    if (!menuOpen) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setMenuOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  return html`<div class="app">
    <button
      type="button"
      class="sr-only"
      onClick=${() => document.querySelector('.stage .page:last-child')?.focus()}
    >본문으로 건너뛰기</button>
    <${Topbar} routeKey=${route.key} onMenu=${() => setMenuOpen(true)} />
    <div class=${cx('scrim', menuOpen && 'is-open')} onClick=${() => setMenuOpen(false)}></div>
    <${Sidebar} open=${menuOpen} routeKey=${route.key} onNavigate=${() => setMenuOpen(false)} />
    <${Stage} renderPage=${renderPage} screenKey=${screenKey} />
  </div>`;
}
