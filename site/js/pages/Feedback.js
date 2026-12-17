// 피드백존 > 훈련일지
// - 훈련이 끝나면 잘한 점 / 아쉬운 점 / 다음 목표를 적고, 팀원들이 댓글로 피드백한다.
// - 팀원 모두 읽고 쓴다. 쓴 사람만 고친다. 감독님은 지울 수 있다(삭제 표시).
import { useMemo, useState } from 'preact/hooks';
import { html, cx } from '../lib/html.js';
import { Icon } from '../ui/icons.js';
import { Empty, PageHead, Segmented, Sheet } from '../ui/common.js';
import { Author, Comments, whenText } from '../ui/Comments.js';
import { useStore, isAdmin } from '../data/store.js';
import { saveLog, deleteLog, myId, useAuthorOf } from '../data/feed.js';
import { fmtKoDate, todayKST } from '../lib/dates.js';
import { navigate } from '../lib/router.js';
import { VideoZone } from './Videos.js';

const SUBNAV = [
  { id: 'logs', label: '훈련일지', icon: 'book' },
  { id: 'video', label: '영상 분석', icon: 'video' },
];

const LOG_FIELDS = [
  { key: 'good', mark: '✔', label: '잘한 점', tone: 'good', placeholder: '예) 리시브할 때 발이 먼저 나갔다' },
  { key: 'improve', mark: '△', label: '아쉬운 점', tone: 'bad', placeholder: '예) 토스가 네트에 너무 붙었다' },
  { key: 'next_goal', mark: '→', label: '다음 목표', tone: 'next', placeholder: '예) 다음엔 토스 높이 일정하게' },
];

export function FeedbackNotReady() {
  const admin = useStore((s) => isAdmin(s));
  return html`<div class="card card--pad notice notice--warn">
    <${Icon} name="alert" />
    <div>
      <p><b>피드백존·포토존 표가 아직 없어요.</b></p>
      <p class="muted small">
        ${admin
          ? 'Supabase에 표를 한 번 추가해야 쓸 수 있어요. README의 "9단계. 피드백존·포토존 표 추가"를 따라 해 주세요.'
          : '감독님이 준비를 마치면 여기서 훈련일지를 쓸 수 있어요.'}
      </p>
    </div>
  </div>`;
}

export function FeedbackPage({ route }) {
  const sub = route?.parts[1] === 'video' ? 'video' : 'logs';

  return html`<div class="wrap feedback-page">
    <${PageHead}
      kicker="FEEDBACK ZONE"
      title="피드백존"
      desc=${sub === 'video' ? '영상을 장면마다 멈춰 보면서, 그 시간에 피드백을 남겨요.' : '훈련이 끝나면 일지를 쓰고, 서로 댓글로 피드백해요.'}
    />

    <nav class="subnav reveal" style="--i:2" aria-label="피드백존 메뉴">
      ${SUBNAV.map(
        (n) => html`<button
          type="button"
          key=${n.id}
          class=${cx('subnav__item', n.id === sub && 'is-active')}
          aria-current=${n.id === sub ? 'page' : undefined}
          onClick=${() => n.id !== sub && navigate(n.id === 'video' ? '/feedback/video' : '/feedback')}
        >
          <${Icon} name=${n.icon} size=${18} /> ${n.label}
        </button>`,
      )}
    </nav>

    ${sub === 'video' ? html`<${VideoZone} route=${route} />` : html`<${LogsBody} />`}
  </div>`;
}

function LogsBody() {
  const { logs, ready, loaded, me, admin } = useStore((s) => ({
    logs: s.logs,
    ready: s.feedReady,
    loaded: s.feedLoaded,
    me: myId(s),
    admin: isAdmin(s),
  }));
  const [filter, setFilter] = useState('all');
  const [editing, setEditing] = useState(null); // null | 'new' | log
  const [open, setOpen] = useState(() => new Set());
  const [shown, setShown] = useState(10);
  const authorOf = useAuthorOf();

  const live = logs.filter((l) => !l.deleted_at && (filter === 'all' || l.author_id === me));
  const days = useMemo(() => {
    const map = new Map();
    for (const l of live) {
      if (!map.has(l.practice_date)) map.set(l.practice_date, []);
      map.get(l.practice_date).push(l);
    }
    return [...map.entries()]
      .sort((a, b) => (a[0] < b[0] ? 1 : -1))
      .map(([date, list]) => [date, list.sort((a, b) => (a.created_at < b.created_at ? 1 : -1))]);
  }, [live]);
  const wroteToday = logs.some((l) => !l.deleted_at && l.author_id === me && l.practice_date === todayKST());

  const toggle = (id) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return html`<div class="logs-body">
    ${!ready ? html`<${FeedbackNotReady} />` : null}

    <div class="logs-toolbar">
      <button type="button" class="btn btn--accent btn--lg" disabled=${!ready} onClick=${() => setEditing('new')}>
        <${Icon} name="edit" /> ${wroteToday ? '일지 하나 더 쓰기' : '오늘 훈련일지 쓰기'}
      </button>
      <${Segmented}
        label="보기"
        options=${[
          { id: 'all', label: '팀 전체' },
          { id: 'mine', label: '내 일지' },
        ]}
        value=${filter}
        onChange=${setFilter}
      />
    </div>

    ${!loaded
      ? html`<p class="muted">불러오는 중…</p>`
      : !days.length
        ? html`<${Empty}
            icon="book"
            title=${filter === 'mine' ? '아직 내가 쓴 일지가 없어요.' : '아직 훈련일지가 없어요.'}
            text="훈련이 끝나면 잘한 점, 아쉬운 점, 다음 목표를 짧게 적어 보세요."
          />`
        : html`<div class="log-days">
            ${days.slice(0, shown).map(
              ([date, list]) => html`<section class="log-day" key=${date}>
                <header class="log-day__head">
                  <h2>${fmtKoDate(date, { year: date.slice(0, 4) !== todayKST().slice(0, 4) })}</h2>
                  <span class="muted small">일지 ${list.length}개</span>
                </header>
                <div class="log-day__list">
                  ${list.map((log) => html`<${LogCard}
                    key=${log.id}
                    log=${log}
                    author=${authorOf(log.author_id)}
                    mine=${log.author_id === me}
                    admin=${admin}
                    open=${open.has(log.id)}
                    onToggle=${() => toggle(log.id)}
                    onEdit=${() => setEditing(log)}
                  />`)}
                </div>
              </section>`,
            )}
            ${days.length > shown
              ? html`<button type="button" class="btn btn--block" onClick=${() => setShown((n) => n + 10)}>지난 일지 더 보기</button>`
              : null}
          </div>`}

    ${editing
      ? html`<${LogEditor} log=${editing === 'new' ? null : editing} onClose=${() => setEditing(null)} />`
      : null}
  </div>`;
}

function LogCard({ log, author, mine, admin, open, onToggle, onEdit }) {
  const comments = useStore((s) => s.comments.filter((c) => c.log_id === log.id && !c.deleted_at).length);
  return html`<article class=${cx('log-card card', mine && 'is-mine')}>
    <header class="log-card__head">
      <${Author}
        info=${author}
        size=${36}
        sub=${html`${whenText(log.created_at)}${log.edited_at ? ' · 고침' : ''}${log._sync === 'pending' ? ' · 저장 중' : ''}${log._sync === 'failed' ? ' · 저장 실패' : ''}`}
      />
      ${mine || admin
        ? html`<div class="log-card__tools">
            ${mine
              ? html`<button type="button" class="btn btn--ghost btn--sm" onClick=${onEdit}><${Icon} name="edit" size=${16} /> 고치기</button>`
              : null}
            <button
              type="button"
              class="btn btn--ghost btn--sm btn--icon"
              aria-label="일지 지우기"
              onClick=${() => {
                if (window.confirm('이 일지를 지울까요? (댓글도 함께 안 보이게 돼요)')) deleteLog(log.id);
              }}
            >
              <${Icon} name="trash" size=${16} />
            </button>
          </div>`
        : null}
    </header>
    <dl class="log-card__rows">
      ${LOG_FIELDS.filter((f) => log[f.key]).map(
        (f) => html`<div class=${cx('log-row', `log-row--${f.tone}`)} key=${f.key}>
          <dt><span class="log-row__mark" aria-hidden="true">${f.mark}</span>${f.label}</dt>
          <dd>${log[f.key]}</dd>
        </div>`,
      )}
    </dl>
    ${log.note ? html`<p class="log-card__note">${log.note}</p>` : null}
    <footer class="log-card__foot">
      <button type="button" class=${cx('btn btn--ghost btn--sm', open && 'is-on')} aria-expanded=${String(open)} onClick=${onToggle}>
        <${Icon} name="chat" size=${16} /> 댓글 ${comments ? html`<b class="tabular">${comments}</b>` : '쓰기'}
      </button>
    </footer>
    ${open ? html`<${Comments} target=${{ log_id: log.id }} autoFocus=${!comments} />` : null}
  </article>`;
}

function LogEditor({ log, onClose }) {
  const [f, setF] = useState(() => ({
    practice_date: log?.practice_date || todayKST(),
    good: log?.good || '',
    improve: log?.improve || '',
    next_goal: log?.next_goal || '',
    note: log?.note || '',
  }));
  const set = (k) => (e) => setF((prev) => ({ ...prev, [k]: e.currentTarget.value }));
  const empty = ![f.good, f.improve, f.next_goal, f.note].some((v) => v.trim());

  function submit(e) {
    e?.preventDefault();
    if (saveLog(f, log)) onClose();
  }

  return html`<${Sheet}
    title=${log ? '훈련일지 고치기' : '훈련일지 쓰기'}
    onClose=${onClose}
    footer=${html`<button type="submit" form="log-form" class="btn btn--accent btn--lg btn--block" disabled=${empty}>
      <${Icon} name="check" /> ${log ? '고친 내용 저장' : '일지 올리기'}
    </button>`}
  >
    <form id="log-form" class="log-form" onSubmit=${submit}>
      <label class="field">
        <span class="field__label">훈련 날짜</span>
        <input class="input" type="date" required max=${todayKST()} value=${f.practice_date} onInput=${set('practice_date')} />
      </label>
      ${LOG_FIELDS.map(
        (x) => html`<label class=${cx('field log-form__field', `log-row--${x.tone}`)} key=${x.key}>
          <span class="field__label"><span><span class="log-row__mark" aria-hidden="true">${x.mark}</span> ${x.label}</span><span class="field__hint">${f[x.key].length}/500</span></span>
          <textarea class="textarea" rows="2" maxlength="500" placeholder=${x.placeholder} value=${f[x.key]} onInput=${set(x.key)}></textarea>
        </label>`,
      )}
      <label class="field">
        <span class="field__label">더 쓰고 싶은 말 <span class="field__hint">선택</span></span>
        <textarea class="textarea" rows="3" maxlength="1500" placeholder="오늘 느낀 점, 궁금한 점, 감독님께 하고 싶은 말" value=${f.note} onInput=${set('note')}></textarea>
      </label>
      <p class="muted small">팀원 모두가 읽을 수 있어요. 한 칸 이상 적으면 올릴 수 있어요.</p>
    </form>
  <//>`;
}
