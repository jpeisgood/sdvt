// 주소(#/...) 기반 화면 이동
// - GitHub Pages에서 새로고침해도 404가 나지 않도록 해시 주소를 쓴다.
// - history.state에 순번을 저장해서 "앞으로/뒤로" 방향을 알아내고, 화면 전환 방향을 정한다.

const listeners = new Set();
let index = typeof history.state?.i === 'number' ? history.state.i : 0;
if (typeof history.state?.i !== 'number') {
  history.replaceState({ ...(history.state || {}), i: index }, '');
}

export function parse(hash = location.hash) {
  const raw = (hash || '').replace(/^#/, '') || '/';
  const [pathPart, queryPart = ''] = raw.split('?');
  const parts = pathPart.split('/').filter(Boolean).map(decodeURIComponent);
  const query = Object.fromEntries(new URLSearchParams(queryPart));
  return {
    path: `/${parts.join('/')}`,
    parts,
    query,
    key: parts[0] || 'home',
    href: `#${raw.startsWith('/') ? raw : `/${raw}`}`,
  };
}

let current = parse();
let lastDir = 'none';

export const getRoute = () => current;
export const getDirection = () => lastDir;

function emit(dir) {
  const next = parse();
  if (next.href === current.href) return;
  current = next;
  lastDir = dir;
  listeners.forEach((fn) => fn(current, dir));
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function navigate(to, { replace = false } = {}) {
  const target = to.startsWith('#') ? to : `#${to.startsWith('/') ? to : `/${to}`}`;
  if (target === location.hash || (target === '#/' && !location.hash)) return;
  if (replace) {
    history.replaceState({ i: index }, '', target);
    emit('none');
  } else {
    index += 1;
    history.pushState({ i: index }, '', target);
    emit('fwd');
  }
}

/** 뒤로 가기. 처음 들어온 화면이면 fallback으로 이동 */
export function back(fallback = '/') {
  if (index > 0) history.back();
  else navigate(fallback, { replace: true });
}

window.addEventListener('popstate', (e) => {
  const ni = typeof e.state?.i === 'number' ? e.state.i : index + 1;
  const dir = ni < index ? 'back' : 'fwd';
  index = ni;
  if (typeof e.state?.i !== 'number') history.replaceState({ i: index }, '');
  emit(dir);
});

/** <a> 클릭을 가로채서 navigate()로 처리 */
export function onLinkClick(e) {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const a = e.currentTarget;
  const href = a.getAttribute('href');
  if (!href || !href.startsWith('#')) return;
  e.preventDefault();
  navigate(href);
}
