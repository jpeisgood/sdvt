// 댓글 목록과 입력 칸 (훈련일지·사진 공용)
import { useState } from 'preact/hooks';
import { html, cx } from '../lib/html.js';
import { Icon } from './icons.js';
import { Jersey } from './Jersey.js';
import { useStore, isAdmin } from '../data/store.js';
import { addComment, deleteComment, myId, useAuthorOf } from '../data/feed.js';
import { fmtKoDate, fmtTime, toKSTDate, todayKST } from '../lib/dates.js';

/** 글쓴이 표시 (작은 유니폼 + 이름) */
export function Author({ info, size = 30, sub }) {
  return html`<span class="author">
    ${info.number != null
      ? html`<${Jersey} number=${info.number} size=${size} />`
      : html`<span class=${cx('author__dot', info.coach && 'is-coach')} style=${`--s:${size}px`}><${Icon} name=${info.coach ? 'whistle' : 'user'} size=${Math.round(size * 0.55)} /></span>`}
    <span class="author__text">
      <span class="author__name">${info.name}${info.coach ? html` <span class="chip chip--navy author__role">감독</span>` : null}</span>
      ${sub ? html`<span class="author__sub">${sub}</span>` : null}
    </span>
  </span>`;
}

/** '오늘 19:20' / '12월 3일 (수) 19:20' */
export function whenText(iso) {
  if (!iso) return '';
  const d = toKSTDate(new Date(iso));
  return `${d === todayKST() ? '오늘' : fmtKoDate(d)} ${fmtTime(iso)}`;
}

export function Comments({ target, autoFocus }) {
  const { comments, admin, me } = useStore((s) => ({ comments: s.comments, admin: isAdmin(s), me: myId(s) }));
  const authorOf = useAuthorOf();
  const [text, setText] = useState('');
  const list = comments.filter(
    (c) => !c.deleted_at && (target.log_id ? c.log_id === target.log_id : c.photo_id === target.photo_id),
  );

  function submit(e) {
    e?.preventDefault();
    if (addComment(target, text)) setText('');
  }

  return html`<div class="comments">
    ${list.length
      ? html`<ul class="comments__list">
          ${list.map((c) => {
            const a = authorOf(c.author_id);
            return html`<li class="comment" key=${c.id}>
              <${Author} info=${a} size=${26} />
              <div class="comment__body">
                <p class="comment__meta">
                  <b>${a.name}</b>
                  <span class="muted">${whenText(c.created_at)}</span>
                  ${c._sync === 'pending' ? html`<span class="muted">· 저장 중</span>` : null}
                  ${c._sync === 'failed' ? html`<span class="text-miss">· 저장 실패</span>` : null}
                </p>
                <p class="comment__text">${c.body}</p>
              </div>
              ${c.author_id === me || admin
                ? html`<button type="button" class="btn btn--ghost btn--sm btn--icon comment__del" aria-label="댓글 지우기" onClick=${() => deleteComment(c.id)}>
                    <${Icon} name="trash" size=${16} />
                  </button>`
                : null}
            </li>`;
          })}
        </ul>`
      : null}
    <form class="comments__form" onSubmit=${submit}>
      <input
        class="input"
        type="text"
        maxlength="500"
        placeholder="댓글로 피드백을 남겨 보세요"
        aria-label="댓글"
        value=${text}
        autofocus=${autoFocus}
        onInput=${(e) => setText(e.currentTarget.value)}
      />
      <button type="submit" class="btn btn--primary" disabled=${!text.trim()}>등록</button>
    </form>
  </div>`;
}
