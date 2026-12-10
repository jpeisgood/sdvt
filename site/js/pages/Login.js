// 로그인 / 가입 (팀 초대코드가 있어야 가입할 수 있다)
// 아이디는 영문 소문자·숫자·밑줄. 이메일은 쓰지 않는다(학생 개인정보를 받지 않기 위해).
import { useState } from 'preact/hooks';
import { html, cx } from '../lib/html.js';
import { Icon } from '../ui/icons.js';
import { Jersey } from '../ui/Jersey.js';
import { signIn, signUp, toast } from '../data/store.js';
import { CONFIG } from '../config.js';
import { back } from '../lib/router.js';

const USERNAME = /^[a-z0-9_]{3,20}$/;
const INVITE = /^[A-Z0-9]{6,16}$/;

function friendly(err) {
  if (err?.user) return err.message;
  if (/fetch|network|load failed/i.test(err?.message || '')) return '인터넷 연결을 확인하고 다시 시도해 주세요.';
  return `잠시 후 다시 시도해 주세요. (${err?.message || '알 수 없는 오류'})`;
}

export function LoginPage({ preview = false }) {
  const [tab, setTab] = useState('signin');
  const [f, setF] = useState({ username: '', password: '', password2: '', displayName: '', inviteCode: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [showPw, setShowPw] = useState(false);
  const set = (k, transform = (v) => v) => (e) => setF((s) => ({ ...s, [k]: transform(e.currentTarget.value) }));

  async function submit(e) {
    e.preventDefault();
    setError('');
    const username = f.username.trim().toLowerCase();
    if (!USERNAME.test(username)) return setError('아이디는 영문 소문자, 숫자, 밑줄(_)로 3~20자예요.');
    if (f.password.length < 8) return setError('비밀번호는 8자 이상이에요.');
    if (tab === 'signup') {
      const code = f.inviteCode.trim().toUpperCase();
      if (!INVITE.test(code)) return setError('초대코드를 확인해 주세요. 영문 대문자와 숫자로 되어 있어요.');
      const name = f.displayName.trim();
      if (!name || name.length > 20) return setError('이름은 1~20자로 적어 주세요.');
      if (f.password !== f.password2) return setError('비밀번호 확인이 달라요.');
    }
    if (preview) {
      toast('미리보기 화면이라 실제로 로그인하지는 않아요.', { kind: 'warn' });
      return;
    }
    setBusy(true);
    try {
      if (tab === 'signin') await signIn({ username, password: f.password });
      else await signUp({ username, password: f.password, displayName: f.displayName.trim(), inviteCode: f.inviteCode.trim().toUpperCase() });
    } catch (err) {
      setError(friendly(err));
    } finally {
      setBusy(false);
    }
  }

  const switchTab = (t) => {
    setTab(t);
    setError('');
  };

  return html`<div class="login">
    <div class="login__art" aria-hidden="true">
      <svg class="login__court" viewBox="0 0 600 900" preserveAspectRatio="xMidYMid slice">
        <g fill="none" stroke="#fff" stroke-width="4">
          <rect x="60" y="90" width="480" height="720" />
          <line x1="60" y1="450" x2="540" y2="450" stroke-width="10" />
          <line x1="60" y1="330" x2="540" y2="330" />
          <line x1="60" y1="570" x2="540" y2="570" />
        </g>
      </svg>
      <div class="login__jerseys">
        <${Jersey} number="7" size=${140} />
        <${Jersey} number="10" size=${116} />
        <${Jersey} number="2" size=${96} />
      </div>
    </div>

    <div class="login__panel">
      ${preview
        ? html`<button type="button" class="btn btn--ghost btn--sm login__back" onClick=${() => back('/')}>
            <${Icon} name="left" size=${18} /> 돌아가기
          </button>`
        : null}
      <div class="login__brand">
        <img src="./assets/team-logo.png" alt="성덕중학교 배구부 로고" width="110" height="89" />
        <p class="kicker">${CONFIG.TEAM_NAME_EN}</p>
        <h1 class="login__title">성덕중학교 배구부</h1>
        <p class="login__since num">SINCE ${CONFIG.SINCE}</p>
      </div>

      <div class="segmented login__tabs" role="tablist" aria-label="로그인 또는 가입">
        <button type="button" role="tab" aria-selected=${String(tab === 'signin')} aria-pressed=${String(tab === 'signin')} onClick=${() => switchTab('signin')}>로그인</button>
        <button type="button" role="tab" aria-selected=${String(tab === 'signup')} aria-pressed=${String(tab === 'signup')} onClick=${() => switchTab('signup')}>처음이에요 (가입)</button>
      </div>

      <form class="form-grid login__form" onSubmit=${submit} novalidate>
        ${error ? html`<p class="form-error" role="alert">${error}</p>` : null}
        ${tab === 'signup'
          ? html`<label class="field">
              <span class="field__label">팀 초대코드 <span class="field__hint">감독님께 받은 코드</span></span>
              <input class="input input--code" value=${f.inviteCode} onInput=${set('inviteCode', (v) => v.toUpperCase().replace(/[^A-Z0-9]/g, ''))} maxlength="16" autocomplete="off" autocapitalize="characters" spellcheck="false" required />
            </label>
            <label class="field">
              <span class="field__label">이름 <span class="field__hint">팀에서 보일 이름</span></span>
              <input class="input" value=${f.displayName} onInput=${set('displayName')} maxlength="20" autocomplete="nickname" required />
            </label>`
          : null}
        <label class="field">
          <span class="field__label">아이디 ${tab === 'signup' ? html`<span class="field__hint">영문 소문자·숫자·밑줄 3~20자</span>` : null}</span>
          <input class="input" value=${f.username} onInput=${set('username', (v) => v.toLowerCase())} maxlength="20" autocomplete="username" autocapitalize="none" spellcheck="false" required />
        </label>
        <label class="field">
          <span class="field__label">비밀번호 ${tab === 'signup' ? html`<span class="field__hint">8자 이상</span>` : null}</span>
          <span class="input-wrap">
            <input class="input" type=${showPw ? 'text' : 'password'} value=${f.password} onInput=${set('password')} autocomplete=${tab === 'signin' ? 'current-password' : 'new-password'} required />
            <button type="button" class="input-wrap__btn" onClick=${() => setShowPw((v) => !v)} aria-pressed=${String(showPw)}>${showPw ? '숨기기' : '보기'}</button>
          </span>
        </label>
        ${tab === 'signup'
          ? html`<label class="field">
              <span class="field__label">비밀번호 확인</span>
              <input class="input" type=${showPw ? 'text' : 'password'} value=${f.password2} onInput=${set('password2')} autocomplete="new-password" required />
            </label>`
          : null}
        <button type="submit" class=${cx('btn btn--primary btn--lg btn--block')} disabled=${busy}>
          ${busy ? html`<${Icon} name="refresh" class="spin" />` : html`<${Icon} name=${tab === 'signin' ? 'key' : 'check'} />`}
          ${tab === 'signin' ? '로그인' : '가입하고 들어가기'}
        </button>
      </form>

      <p class="login__help muted small">
        ${tab === 'signin'
          ? '비밀번호를 잊었으면 감독님께 말해 주세요. 감독님이 새 비밀번호를 정해 줄 수 있어요.'
          : '초대코드는 우리 팀만 알고 있어야 해요. 다른 사람에게 보내지 마세요.'}
      </p>
    </div>
  </div>`;
}
