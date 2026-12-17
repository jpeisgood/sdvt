// SDVT 시작점
import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { html } from './lib/html.js';
import { useStore, boot, canRecord } from './data/store.js';
import { Shell } from './ui/Shell.js';
import { SvgDefs } from './ui/SvgDefs.js';
import { Toasts } from './ui/common.js';
import { Icon } from './ui/icons.js';
import { HomePage } from './pages/Home.js';
import { LockerPage } from './pages/Locker.js';
import { ServeRecordPage } from './pages/ServeRecord.js';
import { ServeStatsPage } from './pages/ServeStats.js';
import { LoginPage } from './pages/Login.js';
import { AdminPage } from './pages/Admin.js';
import { MatchPage } from './pages/Match.js';
import { ReceivePage } from './pages/Receive.js';
import { FeedbackPage } from './pages/Feedback.js';
import { PhotosPage } from './pages/Photos.js';
import { SoonPage, NotFoundPage } from './pages/Soon.js';
import { getRoute, subscribe as onRoute } from './lib/router.js';

const SOON_KEYS = new Set(['tournament']);

/** 같은 화면인지 판단 (다른 화면이면 오른쪽에서 밀려 들어오는 전환) */
function screenKey(route) {
  if (route.key === 'serve') return route.parts[1] === 'stats' ? 'serve/stats' : 'serve';
  if (route.key === 'receive') return route.parts[1] === 'stats' ? 'receive/stats' : 'receive';
  if (route.key === 'match') return route.parts[1] ? `match/${route.parts[1]}` : 'match';
  return route.key; // 락커룸의 선수 프로필(#/locker/<id>)은 같은 화면 위에 시트로 열린다
}

function ServePage({ route }) {
  const recorder = useStore((s) => canRecord(s));
  if (route.parts[1] === 'stats' || !recorder) return html`<${ServeStatsPage} route=${route} />`;
  return html`<${ServeRecordPage} />`;
}

function renderPage(route) {
  switch (route.key) {
    case 'home':
      return html`<${HomePage} />`;
    case 'locker':
      return html`<${LockerPage} route=${route} />`;
    case 'serve':
      return html`<${ServePage} route=${route} />`;
    case 'receive':
      return html`<${ReceivePage} route=${route} />`;
    case 'match':
      return html`<${MatchPage} route=${route} />`;
    case 'feedback':
      return html`<${FeedbackPage} route=${route} />`;
    case 'photos':
      return html`<${PhotosPage} route=${route} />`;
    case 'admin':
      return html`<${AdminPage} />`;
    case 'login':
      return html`<${LoginPage} preview />`;
    default:
      return SOON_KEYS.has(route.key) ? html`<${SoonPage} route=${route} />` : html`<${NotFoundPage} />`;
  }
}

function Splash() {
  return html`<div class="boot">
    <img class="boot__logo" src="./assets/team-logo.png" alt="" width="120" height="97" />
    <p class="boot__text">SDVT 불러오는 중…</p>
  </div>`;
}

function BootError({ message }) {
  return html`<div class="boot boot--error">
    <img class="boot__logo" src="./assets/team-logo.png" alt="" width="96" height="78" />
    <p class="boot__title">기록을 불러오지 못했어요</p>
    <p class="boot__text">인터넷 연결을 확인하고 다시 시도해 주세요. 저장된 기록은 서버에 안전하게 있어요.</p>
    <p class="boot__detail">${message}</p>
    <button type="button" class="btn btn--accent btn--lg" onClick=${() => location.reload()}>
      <${Icon} name="refresh" /> 다시 시도
    </button>
  </div>`;
}

/** 지금 주소의 첫 칸 (로그인 미리보기처럼 앱 틀 밖에서 여는 화면을 고르는 데 쓴다) */
function useRouteKey() {
  const [key, setKey] = useState(() => getRoute().key);
  useEffect(() => onRoute((r) => setKey(r.key)), []);
  return key;
}

function App() {
  const { bootState, bootError, mode, authStatus } = useStore((s) => ({
    bootState: s.boot,
    bootError: s.bootError,
    mode: s.mode,
    authStatus: s.auth.status,
  }));
  const routeKey = useRouteKey();

  let body;
  if (bootState === 'loading') body = html`<${Splash} />`;
  else if (bootState === 'error') body = html`<${BootError} message=${bootError} />`;
  else if (mode === 'live' && authStatus !== 'signedIn') body = authStatus === 'loading' ? html`<${Splash} />` : html`<${LoginPage} />`;
  else if (mode === 'demo' && routeKey === 'login') body = html`<${LoginPage} preview />`;
  else body = html`<${Shell} renderPage=${renderPage} screenKey=${screenKey} />`;

  return html`<${SvgDefs} />${body}<${Toasts} />`;
}

const root = document.getElementById('app');
root.textContent = '';
render(html`<${App} />`, root);
boot();
