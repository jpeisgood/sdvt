// 친선경기 (B 등급: 점수판과 코드 기록 / C 등급: 분석)
// #/match        경기 목록, 새 경기
// #/match/<id>   점수판 + 코드 기록(기록 담당) 또는 경기 흐름(팀원) + 분석
// 점수는 저장하지 않고 코드 기록을 순서대로 다시 계산해서 보여 준다 (lib/scout.js replayMatch).
import { useMemo, useState } from 'preact/hooks';
import { html, cx } from '../lib/html.js';
import { Icon } from '../ui/icons.js';
import { Empty, PageHead, Segmented, Sheet } from '../ui/common.js';
import { useStore, canRecord, isAdmin, createMatch, updateMatch, deleteMatch, recordPlays, toast } from '../data/store.js';
import { lineupCount, pointSources, playerSkillRows, predictPoints, replayMatch, skillCounts, SLOTS } from '../lib/scout.js';
import { LineupCard, LineupEditor, useLineupDraft } from '../ui/Lineup.js';
import { fmtKoDate, todayKST } from '../lib/dates.js';
import { navigate, onLinkClick } from '../lib/router.js';
import {
  CodeEntry,
  CodeGuide,
  DeletedPlays,
  Insights,
  LinkStatsCard,
  PlayerSkillTable,
  RallyFeed,
  SkillTeamTable,
  SourceBars,
  findInsights,
  usePlayerIndex,
} from './scoutShared.js';

export function MatchPage({ route }) {
  return route.parts[1] ? html`<${MatchDetail} id=${route.parts[1]} />` : html`<${MatchList} />`;
}

function ScoutNotReady() {
  const admin = useStore((s) => isAdmin(s));
  return html`<div class="card card--pad notice notice--warn">
    <${Icon} name="alert" />
    <div>
      <p><b>경기 기록 표가 아직 없어요.</b></p>
      <p class="muted small">
        ${admin
          ? 'Supabase에 경기·플레이 표를 한 번 추가해야 기록할 수 있어요. README의 "8단계. 친선경기·코드 기록 표 추가"를 따라 해 주세요.'
          : '감독님이 준비를 마치면 여기서 경기를 볼 수 있어요.'}
      </p>
    </div>
  </div>`;
}

/** 경기 한 줄 요약: "2:1 승 · 21-18, 19-21, 21-15" */
function matchSummary(match, plays) {
  const r = replayMatch(match, plays);
  const setScores = r.sets.filter((s) => s.us || s.them).map((s) => `${s.us}-${s.them}`);
  if (!r.sets.length) return { status: '기록 전', tone: 'mid', sets: '' };
  if (r.decided) return { status: `${r.wins.us}:${r.wins.them} ${r.matchWinner === 'us' ? '승' : '패'}`, tone: r.matchWinner === 'us' ? 'good' : 'bad', sets: setScores.join(', ') };
  const c = r.current;
  return { status: `${c.no}세트 ${c.us}:${c.them}`, tone: 'live', sets: setScores.join(', '), wins: r.wins };
}

function MatchList() {
  const { matches, plays, recorder, ready } = useStore((s) => ({ matches: s.matches, plays: s.plays, recorder: canRecord(s), ready: s.scoutReady }));
  const [creating, setCreating] = useState(false);
  const list = matches.filter((m) => !m.deleted_at);
  const byMatch = useMemo(() => {
    const m = new Map();
    for (const p of plays) {
      if (!p.match_id) continue;
      if (!m.has(p.match_id)) m.set(p.match_id, []);
      m.get(p.match_id).push(p);
    }
    return m;
  }, [plays]);

  return html`<div class="wrap match-page">
    <${PageHead}
      kicker="FRIENDLY MATCH"
      title="친선경기"
      desc="경기 점수와 플레이를 코드로 빠르게 기록해요. 전력분석관은 노트북 키보드로, 휴대폰은 버튼으로 기록하고 점수는 자동으로 계산돼요."
      actions=${recorder && ready
        ? html`<button type="button" class="btn btn--accent" onClick=${() => setCreating(true)}><${Icon} name="plus" /> 새 경기</button>`
        : null}
    />
    ${!ready ? html`<${ScoutNotReady} />` : null}
    ${ready && !list.length
      ? html`<div class="card">
          <${Empty} icon="scoreboard" title="아직 경기 기록이 없어요" text=${recorder ? '새 경기를 만들고 첫 서브부터 코드로 기록해 보세요.' : '기록 담당이 경기를 만들면 여기에 나와요.'}>
            ${recorder ? html`<button type="button" class="btn btn--primary" onClick=${() => setCreating(true)}><${Icon} name="plus" /> 새 경기 만들기</button>` : null}
          </${Empty}>
        </div>`
      : null}
    ${list.length
      ? html`<ul class="match-list">
          ${list.map((m) => {
            const sum = matchSummary(m, byMatch.get(m.id) || []);
            return html`<li key=${m.id}>
              <a class="card match-item" href=${`#/match/${m.id}`} onClick=${onLinkClick}>
                <span class="match-item__date">
                  <span class="num">${m.match_date.slice(5).replace('-', '.')}</span>
                  <small>${m.match_date.slice(0, 4)}</small>
                </span>
                <span class="match-item__main">
                  <b>vs ${m.opponent}</b>
                  <span class="muted small">${[fmtKoDate(m.match_date), m.venue, sum.sets].filter(Boolean).join(' · ')}</span>
                </span>
                <span class=${cx('match-item__status', `is-${sum.tone}`)}>
                  ${sum.tone === 'live' && !m.finished_at ? html`<i class="live-dot"></i>` : null}${sum.status}
                </span>
                <${Icon} name="right" />
              </a>
            </li>`;
          })}
        </ul>`
      : null}
    ${creating
      ? html`<${MatchFormSheet}
          onClose=${() => setCreating(false)}
          onSave=${(info) => {
            const row = createMatch(info);
            setCreating(false);
            if (row) navigate(`/match/${row.id}`);
          }}
        />`
      : null}
  </div>`;
}

/** 새 경기 / 경기 정보 고치기 */
function MatchFormSheet({ match, onClose, onSave, onDelete, onToggleFinish }) {
  const [f, setF] = useState(() => ({
    match_date: match?.match_date || todayKST(),
    opponent: match?.opponent || '',
    venue: match?.venue || '',
    best_of: match?.best_of || 3,
    set_points: match?.set_points || 21,
    final_set_points: match?.final_set_points || 21,
    note: match?.note || '',
  }));
  const [err, setErr] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.currentTarget.value });

  function submit(e) {
    e?.preventDefault();
    const opponent = f.opponent.trim();
    if (!opponent) return setErr('상대 팀 이름을 적어 주세요.');
    if (opponent.length > 40) return setErr('상대 팀 이름은 40자까지 적을 수 있어요.');
    const sp = Number(f.set_points);
    const fp = Number(f.final_set_points);
    if (!(sp >= 5 && sp <= 30) || !(fp >= 5 && fp <= 30)) return setErr('세트 점수는 5점에서 30점 사이로 정해 주세요.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.match_date)) return setErr('경기 날짜를 골라 주세요.');
    onSave({ ...f, opponent, best_of: Number(f.best_of), set_points: sp, final_set_points: fp });
  }

  return html`<${Sheet}
    title=${match ? '경기 정보' : '새 경기'}
    onClose=${onClose}
    footer=${html`<button type="submit" form="match-form" class="btn btn--lg btn--primary btn--block"><${Icon} name="check" /> ${match ? '저장' : '경기 만들기'}</button>`}
  >
    <form id="match-form" class="form-grid" onSubmit=${submit}>
      <label class="field">
        <span class="field__label">상대 팀</span>
        <input class="input" value=${f.opponent} onInput=${set('opponent')} placeholder="예: OO중학교" maxlength="40" required />
      </label>
      <label class="field">
        <span class="field__label">경기 날짜</span>
        <input class="input" type="date" value=${f.match_date} onInput=${set('match_date')} required />
      </label>
      <label class="field">
        <span class="field__label">장소 <span class="field__hint">선택</span></span>
        <input class="input" value=${f.venue} onInput=${set('venue')} placeholder="예: 우리 학교 체육관" maxlength="40" />
      </label>
      <div class="field">
        <span class="field__label">세트</span>
        <${Segmented}
          label="몇 세트 경기인지"
          options=${[
            { id: 1, label: '1세트' },
            { id: 3, label: '3세트 (2선승)' },
            { id: 5, label: '5세트 (3선승)' },
          ]}
          value=${Number(f.best_of)}
          onChange=${(v) => setF({ ...f, best_of: v })}
        />
      </div>
      <div class="form-row-2">
        <label class="field">
          <span class="field__label">세트 점수</span>
          <input class="input" type="number" inputmode="numeric" min="5" max="30" value=${f.set_points} onInput=${set('set_points')} />
        </label>
        <label class="field">
          <span class="field__label">마지막 세트 점수</span>
          <input class="input" type="number" inputmode="numeric" min="5" max="30" value=${f.final_set_points} onInput=${set('final_set_points')} />
        </label>
      </div>
      <label class="field">
        <span class="field__label">메모 <span class="field__hint">선택</span></span>
        <textarea class="textarea" rows="2" maxlength="300" value=${f.note} onInput=${set('note')} placeholder="예: 연습 경기, 2학년 위주"></textarea>
      </label>
      ${err ? html`<p class="form-error" role="alert">${err}</p>` : null}
      ${match
        ? html`<div class="row row--wrap match-form__extra">
            <button type="button" class="btn" onClick=${onToggleFinish}>
              <${Icon} name=${match.finished_at ? 'refresh' : 'check'} /> ${match.finished_at ? '경기 다시 열기' : '경기 끝 표시'}
            </button>
            <button type="button" class="btn btn--ghost match-form__delete" onClick=${onDelete}><${Icon} name="x" /> 경기 지우기</button>
          </div>`
        : null}
    </form>
  </${Sheet}>`;
}

function Scoreboard({ match, replay, setNo }) {
  const set = replay.sets.find((s) => s.no === setNo) || null;
  const us = set ? set.us : 0;
  const them = set ? set.them : 0;
  const serving = set && set.started && !set.over ? set.nextServe : null;
  const { byNumber } = usePlayerIndex(useStore((s) => s.players));
  const server = serving === 'us' && set.nextServerJersey != null ? byNumber.get(set.nextServerJersey) : null;
  return html`<section class="scoreboard" aria-label="점수판">
    <div class=${cx('sb-team sb-team--us', serving === 'us' && 'is-serving')}>
      <img src="./assets/team-logo.png" alt="" width="44" height="36" />
      <span class="sb-team__name">성덕중</span>
      <span class="sb-sets-won num" aria-label=${`이긴 세트 ${replay.wins.us}`}>${replay.wins.us}</span>
    </div>
    <div class="sb-center">
      <span class="sb-setno">${setNo}세트${set ? ` · ${set.target}점` : ''}</span>
      <div class="sb-score num" aria-live="polite">
        <b class=${cx(serving === 'us' && 'is-serving')}>${us}</b><span>:</span><b class=${cx(serving === 'them' && 'is-serving')}>${them}</b>
      </div>
      <span class="sb-serve-line">
        ${serving === 'us'
          ? html`<i class="serve-dot"></i> 우리 서브${set.nextServerJersey != null ? ` · ${set.nextServerJersey}번${server ? ` ${server.name}` : ''}` : ''}`
          : serving === 'them'
            ? html`상대 서브 <i class="serve-dot"></i>`
            : set?.over
              ? `${setNo}세트 끝`
              : '세트 시작 전'}
      </span>
    </div>
    <div class=${cx('sb-team sb-team--them', serving === 'them' && 'is-serving')}>
      <span class="sb-team__vs">VS</span>
      <span class="sb-team__name">${match.opponent}</span>
      <span class="sb-sets-won num" aria-label=${`상대가 이긴 세트 ${replay.wins.them}`}>${replay.wins.them}</span>
    </div>
    <ol class="sb-setlist num" aria-label="세트 점수">
      ${replay.sets.map(
        (s) => html`<li key=${s.no} class=${cx(s.no === setNo && 'is-now', s.winner && `won-${s.winner}`)}>
          <small>${s.no}세트</small> ${s.us}-${s.them}
        </li>`,
      )}
    </ol>
  </section>`;
}

/** 세트 시작: 코트 배치, 첫 서브 팀, 우리 서브 순서 */
function SetStartPanel({ match, setNo, defaultServe, defaultOrder, defaultLineup, onCancel, players }) {
  const { byNumber, active } = usePlayerIndex(players);
  const roster = useMemo(() => [...active].filter((p) => p.number != null).sort((a, b) => a.number - b.number), [active]);
  const draftState = useLineupDraft(defaultLineup);
  const court = draftState.draft;
  const courtSet = new Set(court.filter((n) => n != null));
  const [serve, setServe] = useState(defaultServe || 'us');
  const [order, setOrder] = useState(defaultOrder || '');
  const nums = order
    .split(/[^0-9]+/)
    .filter(Boolean)
    .map(Number)
    .filter((n) => n >= 0 && n <= 99);
  const unknown = nums.filter((n) => !byNumber.has(n));
  const offCourt = nums.filter((n) => !courtSet.has(n));
  const dup = nums.filter((n, i) => nums.indexOf(n) !== i);
  const placed = lineupCount(court);

  function addToOrder(n) {
    if (nums.includes(n)) return;
    setOrder([...nums, n].join(' '));
  }

  function start() {
    if (!placed) {
      toast('먼저 코트에 선수를 배치해 주세요.', { kind: 'warn' });
      return;
    }
    if (nums.length > 12) {
      toast('서브 순서는 12명까지 적을 수 있어요.', { kind: 'warn' });
      return;
    }
    recordPlays([
      {
        context: 'match',
        match_id: match.id,
        set_no: setNo,
        kind: 'set_start',
        team: serve,
        serve_order: nums.length ? nums : null,
        lineup: court,
        code: `${setNo}세트 시작`,
      },
    ]);
    onCancel?.();
  }

  return html`<section class="card card--pad set-start" aria-labelledby="set-start-title">
    <h2 class="card__title" id="set-start-title"><${Icon} name="whistle" /> ${setNo}세트 시작</h2>
    <div class="field">
      <span class="field__label">코트 배치 <span class="field__hint">${setNo > 1 ? '앞 세트 배치를 불러왔어요' : '선발 9명'}</span></span>
      <${LineupEditor} draftState=${draftState} roster=${roster} byNumber=${byNumber} />
    </div>
    <div class="field">
      <span class="field__label">첫 서브</span>
      <${Segmented}
        label="첫 서브 팀"
        options=${[
          { id: 'us', label: '우리 서브' },
          { id: 'them', label: '상대 서브' },
        ]}
        value=${serve}
        onChange=${setServe}
      />
    </div>
    <label class="field">
      <span class="field__label">우리 서브 순서 <span class="field__hint">선택 · 등번호를 띄어서</span></span>
      <input class="input input--mono" inputmode="numeric" value=${order} onInput=${(e) => setOrder(e.currentTarget.value)} placeholder="예: 7 3 5 12 9 1 4 8 10" />
    </label>
    ${placed
      ? html`<div class="serve-order-pick" role="group" aria-label="코트 선수를 눌러 서브 순서 넣기">
          <span class="muted small">눌러서 순서 넣기</span>
          ${court.map((n, i) =>
            n == null
              ? null
              : html`<button type="button" key=${i} class="btn btn--sm" disabled=${nums.includes(n)} onClick=${() => addToOrder(n)}>
                  <b class="num">${n}</b> ${SLOTS[i].label}
                </button>`,
          )}
          ${nums.length ? html`<button type="button" class="btn btn--sm btn--ghost" onClick=${() => setOrder('')}>순서 지우기</button>` : null}
        </div>`
      : null}
    ${nums.length
      ? html`<ol class="serve-order">
          ${nums.map((n, i) => {
            const p = byNumber.get(n);
            return html`<li key=${i} class=${cx(!p && 'is-unknown')}><span class="num">${i + 1}</span> ${n}번 ${p ? p.name : '(명단에 없음)'}</li>`;
          })}
        </ol>`
      : html`<p class="muted small">서브 순서를 적으면 점수판에 지금 서버가 나오고, 우리 서브는 번호 없이 <code>S+</code>처럼만 쳐도 돼요.</p>`}
    ${dup.length ? html`<p class="form-error">같은 번호가 두 번 있어요: ${[...new Set(dup)].join(', ')}번</p>` : null}
    ${offCourt.length && !dup.length ? html`<p class="form-error">코트에 없는 번호가 있어요: ${offCourt.join(', ')}번</p>` : null}
    ${unknown.length && !dup.length && !offCourt.length ? html`<p class="muted small">명단에 없는 번호는 번호만 저장해요.</p>` : null}
    <div class="row row--wrap set-start__actions">
      <button type="button" class="btn btn--lg btn--primary" onClick=${start} disabled=${dup.length > 0 || offCourt.length > 0 || !placed}><${Icon} name="lock" /> 배치완료 · ${setNo}세트 시작</button>
      ${onCancel && setNo > 1 ? html`<button type="button" class="btn btn--lg btn--ghost" onClick=${onCancel}>취소</button>` : null}
    </div>
  </section>`;
}

function MatchDetail({ id }) {
  const { matches, plays, players, recorder, ready, booting } = useStore((s) => ({
    matches: s.matches,
    plays: s.plays,
    players: s.players,
    recorder: canRecord(s),
    ready: s.scoutReady,
    booting: s.boot !== 'ready',
  }));
  const match = matches.find((m) => m.id === id) || null;
  const matchPlays = useMemo(() => plays.filter((p) => p.match_id === id), [plays, id]);
  const replay = useMemo(() => (match ? replayMatch(match, matchPlays) : null), [match, matchPlays]);
  const { playerOf, byNumber, active } = usePlayerIndex(players);
  const roster = useMemo(() => [...active].filter((p) => p.number != null).sort((a, b) => a.number - b.number), [active]);
  const [tab, setTab] = useState(recorder ? 'record' : 'flow');
  const [startingSet, setStartingSet] = useState(null);
  const [editing, setEditing] = useState(false);
  const [feedSet, setFeedSet] = useState(null);

  if (!match || match.deleted_at) {
    return html`<div class="wrap">
      <a class="back-link" href="#/match" onClick=${onLinkClick}><${Icon} name="left" /> 친선경기</a>
      <div class="card">
        <${Empty} icon="scoreboard" title=${booting ? '불러오는 중이에요' : '경기를 찾을 수 없어요'} text=${booting ? '' : '지워졌거나 주소가 바뀌었어요.'} />
      </div>
    </div>`;
  }

  const cur = replay.current;
  const curNo = cur ? cur.no : 1;
  const needFirstStart = !cur || (!cur.started && !cur.rallies.length);
  const recSetNo = startingSet ?? curNo;
  const showStart = recorder && !match.finished_at && (startingSet != null || needFirstStart);
  const curSet = replay.sets.find((s) => s.no === recSetNo) || null;
  const viewSetNo = feedSet && replay.sets.some((s) => s.no === feedSet) ? feedSet : recSetNo;
  const viewSet = replay.sets.find((s) => s.no === viewSetNo) || null;
  const canNextSet = curNo < (match.best_of || 3) && !replay.decided;
  const prevSet = replay.sets.find((s) => s.no === recSetNo - 1);
  const tabs = recorder
    ? [
        { id: 'record', label: '기록' },
        { id: 'stats', label: '분석' },
      ]
    : [
        { id: 'flow', label: '경기 흐름' },
        { id: 'stats', label: '분석' },
      ];

  return html`<div class="wrap match-detail">
    <div class="match-head">
      <a class="back-link" href="#/match" onClick=${onLinkClick}><${Icon} name="left" /> 친선경기</a>
      <div class="match-head__row">
        <div>
          <p class="kicker">FRIENDLY MATCH · ${fmtKoDate(match.match_date)}${match.venue ? ` · ${match.venue}` : ''}</p>
          <h1 class="match-head__title">vs ${match.opponent} ${match.finished_at ? html`<span class="chip chip--line">경기 끝</span>` : null}</h1>
        </div>
        <div class="row">
          <${Segmented} label="화면" options=${tabs} value=${tab} onChange=${setTab} />
          ${recorder ? html`<button type="button" class="btn btn--ghost btn--icon" aria-label="경기 정보" title="경기 정보" onClick=${() => setEditing(true)}><${Icon} name="edit" /></button>` : null}
        </div>
      </div>
    </div>

    ${!ready ? html`<${ScoutNotReady} />` : null}

    <${Scoreboard} match=${match} replay=${replay} setNo=${startingSet ?? curNo} />

    ${tab === 'stats'
      ? html`<${MatchAnalysis} match=${match} replay=${replay} plays=${matchPlays} players=${players} />`
      : html`<div class="scout-grid">
          <div class="scout-main">
            ${recorder && !match.finished_at && cur?.over && startingSet == null
              ? html`<div class=${cx('card card--pad set-over', `won-${cur.winner}`)} role="status">
                  <${Icon} name=${cur.winner === 'us' ? 'sparkle' : 'whistle'} />
                  <div class="set-over__text">
                    <b>${cur.no}세트 ${cur.us}:${cur.them} ${cur.winner === 'us' ? '우리가 이겼어요!' : '상대가 가져갔어요.'}</b>
                    <span class="muted small">${replay.decided ? `경기 결과 ${replay.wins.us}:${replay.wins.them} ${replay.matchWinner === 'us' ? '승리' : '패배'}` : '점수가 맞으면 다음 세트를 시작해요. 틀렸으면 기록을 고쳐 주세요.'}</span>
                  </div>
                  ${replay.decided
                    ? html`<button type="button" class="btn btn--accent" onClick=${() => updateMatch(match.id, { finished_at: new Date().toISOString() })}><${Icon} name="check" /> 경기 끝</button>`
                    : html`<button type="button" class="btn btn--accent" onClick=${() => setStartingSet(cur.no + 1)}>${cur.no + 1}세트 시작 <${Icon} name="right" /></button>`}
                </div>`
              : null}

            ${recorder && ready && !match.finished_at
              ? showStart
                ? html`<${SetStartPanel}
                    key=${recSetNo}
                    match=${match}
                    setNo=${recSetNo}
                    players=${players}
                    defaultServe=${prevSet?.firstServe ? (prevSet.firstServe === 'us' ? 'them' : 'us') : 'us'}
                    defaultOrder=${prevSet?.serveOrder?.length ? prevSet.serveOrder.join(' ') : ''}
                    defaultLineup=${prevSet?.lineup || null}
                    onCancel=${() => setStartingSet(null)}
                  />`
                : html`<${LineupCard}
                    key=${`lineup-${recSetNo}`}
                    title=${`${recSetNo}세트 코트 배치`}
                    saved=${curSet && lineupCount(curSet.lineup) ? curSet.lineup : null}
                    roster=${roster}
                    byNumber=${byNumber}
                    canEdit=${recorder}
                    allowSub
                    onSave=${(lineup, reason, code) =>
                      recordPlays([{ context: 'match', match_id: match.id, set_no: recSetNo, kind: 'lineup', team: 'us', lineup, lineup_reason: reason, code }])}
                  />
                  <${CodeEntry}
                    context="match"
                    matchId=${match.id}
                    setNo=${recSetNo}
                    nextServer=${curSet && curSet.nextServe === 'us' ? curSet.nextServerJersey : null}
                    players=${players}
                    lineup=${curSet && lineupCount(curSet.lineup) ? curSet.lineup : null}
                    disabled=${!(curSet && lineupCount(curSet.lineup))}
                    disabledText="먼저 위에서 코트 배치를 끝내 주세요"
                    undoFilter=${(r) => r.match_id === match.id}
                    predict=${(rows) => predictPoints(match, matchPlays, rows)}
                  />`
              : null}
            ${recorder && match.finished_at
              ? html`<p class="card card--pad muted small">경기 끝 표시가 되어 있어요. 더 기록하려면 위의 연필 버튼에서 "경기 다시 열기"를 눌러 주세요.</p>`
              : null}

            <section class="card card--pad" aria-labelledby="feed-title">
              <div class="card__head">
                <h2 class="card__title" id="feed-title"><${Icon} name="scoreboard" /> 경기 흐름</h2>
                ${replay.sets.length > 1
                  ? html`<${Segmented}
                      label="세트"
                      options=${replay.sets.map((s) => ({ id: s.no, label: `${s.no}세트` }))}
                      value=${viewSetNo}
                      onChange=${setFeedSet}
                    />`
                  : null}
              </div>
              <${RallyFeed} set=${viewSet} playerOf=${playerOf} canEdit=${recorder} />
              ${recorder ? html`<${DeletedPlays} plays=${matchPlays} playerOf=${playerOf} canEdit=${recorder} />` : null}
              ${recorder && !match.finished_at && canNextSet && !showStart && !cur?.over && cur?.started
                ? html`<p class="small muted set-skip">
                    세트 점수가 기록과 다르게 끝났나요?
                    <button type="button" class="btn btn--sm btn--ghost" onClick=${() => setStartingSet(curNo + 1)}>${curNo + 1}세트로 넘어가기</button>
                  </p>`
                : null}
            </section>
          </div>
          ${recorder ? html`<aside class="scout-side"><${CodeGuide} isMatch /></aside>` : null}
        </div>`}

    ${editing
      ? html`<${MatchFormSheet}
          match=${match}
          onClose=${() => setEditing(false)}
          onSave=${(info) => {
            updateMatch(match.id, {
              match_date: info.match_date,
              opponent: info.opponent,
              venue: info.venue?.trim() || null,
              best_of: info.best_of,
              set_points: info.set_points,
              final_set_points: info.final_set_points,
              note: info.note?.trim() || null,
            });
            setEditing(false);
            toast('경기 정보를 저장했어요.');
          }}
          onToggleFinish=${() => {
            updateMatch(match.id, { finished_at: match.finished_at ? null : new Date().toISOString() });
            setEditing(false);
          }}
          onDelete=${() => {
            if (!window.confirm(`vs ${match.opponent} 경기를 지울까요? 목록에서 사라지지만 기록은 서버에 남아서 감독님이 되살릴 수 있어요.`)) return;
            deleteMatch(match.id);
            setEditing(false);
            navigate('/match');
            toast('경기를 지웠어요.');
          }}
        />`
      : null}
  </div>`;
}

function MatchAnalysis({ match, replay, plays, players }) {
  const [setFilter, setSetFilter] = useState('all');
  const live = plays.filter((p) => !p.deleted_at);
  const scoped = setFilter === 'all' ? live : live.filter((p) => p.set_no === setFilter);
  const sets = setFilter === 'all' ? replay.sets : replay.sets.filter((s) => s.no === setFilter);
  const counts = useMemo(() => skillCounts(scoped), [scoped]);
  const rows = useMemo(() => playerSkillRows(scoped, players), [scoped, players]);
  const sources = useMemo(() => pointSources(sets), [sets]);
  const insights = findInsights({ counts, rows, sources });
  const options = [{ id: 'all', label: '전체' }, ...replay.sets.map((s) => ({ id: s.no, label: `${s.no}세트` }))];

  if (!live.some((p) => p.kind !== 'set_start')) {
    return html`<div class="card"><${Empty} icon="chart" title="아직 분석할 기록이 없어요" text="경기 기록이 쌓이면 득점 방법, 실점 원인, 선수별 기록이 여기에 나와요." /></div>`;
  }

  return html`<div class="analysis">
    ${replay.sets.length > 1 ? html`<div class="analysis__filter"><${Segmented} label="세트" options=${options} value=${setFilter} onChange=${setSetFilter} /></div>` : null}
    <div class="analysis__grid">
      <section class="card card--pad"><${SourceBars} title="우리 득점 방법" items=${sources.win} tone="ok" /></section>
      <section class="card card--pad"><${SourceBars} title="우리 실점 원인" items=${sources.loss} tone="miss" /></section>
    </div>
    <section class="card card--pad" aria-labelledby="ins-title">
      <h2 class="card__title" id="ins-title"><${Icon} name="target" /> 눈에 띄는 점</h2>
      <${Insights} items=${insights} />
    </section>
    <${LinkStatsCard} plays=${scoped} players=${players} />
    <section class="card card--pad" aria-labelledby="team-title">
      <div class="card__head"><h2 class="card__title" id="team-title"><${Icon} name="chart" /> 기술별 팀 기록</h2><span class="muted small">우리 팀만 · vs ${match.opponent}</span></div>
      <${SkillTeamTable} counts=${counts} />
    </section>
    <section class="card card--pad" aria-labelledby="player-title">
      <div class="card__head"><h2 class="card__title" id="player-title"><${Icon} name="people" /> 선수별 기록</h2></div>
      <${PlayerSkillTable} rows=${rows} />
    </section>
  </div>`;
}
