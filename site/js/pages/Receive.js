// 리시브·토스·공격 (2단계)
// #/receive        연습 코드 기록 (기록 담당) — 친선경기와 같은 코드
// #/receive/stats  기술별·선수별 통계 (날짜별 / 주간 / 월별 / 누적)
import { useMemo, useState } from 'preact/hooks';
import { html } from '../lib/html.js';
import { Icon } from '../ui/icons.js';
import { Empty, PeriodBar, Segmented, Tile, rateParts } from '../ui/common.js';
import { useStore, canRecord, recordPlays } from '../data/store.js';
import { inPeriod } from '../data/stats.js';
import { SKILLS, SKILL_NAME, latestLineupRow, playerSkillRows, skillCounts } from '../lib/scout.js';
import { LineupCard } from '../ui/Lineup.js';
import { fmtKoDate, todayKST } from '../lib/dates.js';
import { onLinkClick } from '../lib/router.js';
import {
  CodeEntry,
  CodeGuide,
  DeletedPlays,
  Insights,
  LinkStatsCard,
  PlayRow,
  PlayerSkillTable,
  SkillTeamTable,
  findInsights,
  usePlayerIndex,
} from './scoutShared.js';

function ReceiveTabs({ current }) {
  return html`<nav class="segmented serve-tabs" aria-label="리시브·토스·공격 메뉴">
    <a href="#/receive" aria-current=${current === 'record' ? 'page' : undefined} onClick=${onLinkClick}>기록하기</a>
    <a href="#/receive/stats" aria-current=${current === 'stats' ? 'page' : undefined} onClick=${onLinkClick}>통계</a>
  </nav>`;
}

export function ReceivePage({ route }) {
  const recorder = useStore((s) => canRecord(s));
  const tab = route.parts[1] === 'stats' || !recorder ? 'stats' : 'record';
  return tab === 'record' ? html`<${ReceiveRecord} />` : html`<${ReceiveStats} recorder=${recorder} />`;
}

function Head({ current, recorder, date }) {
  return html`<div class="serve-head">
    <div class="serve-head__text">
      <p class="kicker">RECEIVE · SET · ATTACK${date ? ` · ${fmtKoDate(date)}` : ''}</p>
      <h1 class="serve-head__title">리시브·토스·공격</h1>
    </div>
    ${recorder ? html`<${ReceiveTabs} current=${current} />` : null}
  </div>`;
}

function ReceiveRecord() {
  const { plays, players, ready } = useStore((s) => ({ plays: s.plays, players: s.players, ready: s.scoutReady }));
  const today = todayKST();
  const { playerOf, byNumber, active } = usePlayerIndex(players);
  const roster = useMemo(() => [...active].filter((p) => p.number != null).sort((a, b) => a.number - b.number), [active]);
  const lastRow = useMemo(() => latestLineupRow(plays, (p) => p.context === 'practice'), [plays]);
  const todayRow = lastRow && lastRow.practice_date === today ? lastRow : null;
  const todayPlays = useMemo(() => plays.filter((p) => p.context === 'practice' && p.practice_date === today), [plays, today]);
  const live = todayPlays.filter((p) => !p.deleted_at);
  const counts = skillCounts(live);

  return html`<div class="wrap receive-page">
    <${Head} current="record" recorder date=${today} />
    ${!ready
      ? html`<div class="card card--pad notice notice--warn"><${Icon} name="alert" /><div><p><b>코드 기록 표가 아직 없어요.</b></p><p class="muted small">감독님이 README의 "8단계. 친선경기·코드 기록 표 추가"를 마치면 기록할 수 있어요.</p></div></div>`
      : null}
    <div class="scout-grid">
      <div class="scout-main">
        ${ready
          ? html`<${LineupCard}
              key=${lastRow?.id || 'none'}
              title="오늘 연습 코트 배치"
              saved=${todayRow?.lineup || null}
              seed=${lastRow?.lineup || null}
              roster=${roster}
              byNumber=${byNumber}
              canEdit=${true}
              note=${!todayRow && lastRow ? html`<p class="muted small">지난 연습(${fmtKoDate(lastRow.practice_date)}) 배치를 불러왔어요. 확인하고 배치완료를 눌러 주세요.</p>` : null}
              onSave=${(lineup, reason, code) => recordPlays([{ context: 'practice', kind: 'lineup', team: 'us', lineup, lineup_reason: reason, code }])}
            />`
          : null}
        <${CodeEntry}
          context="practice"
          players=${players}
          lineup=${todayRow?.lineup || null}
          disabled=${!ready || !todayRow}
          disabledText=${!ready ? '코드 기록 표를 추가한 뒤에 쓸 수 있어요' : '먼저 위에서 코트 배치를 끝내 주세요'}
          undoFilter=${(r) => r.context === 'practice'}
        />
        <section class="card card--pad" aria-labelledby="today-title">
          <div class="card__head">
            <h2 class="card__title" id="today-title"><${Icon} name="receive" /> 오늘 기록</h2>
            <span class="muted small">${SKILLS.filter((s) => counts[s].n).map((s) => `${SKILL_NAME[s]} ${counts[s].n}`).join(' · ') || '아직 없어요'}</span>
          </div>
          ${live.length
            ? html`<ol class="play-list play-list--scroll">
                ${[...live].reverse().slice(0, 80).map((p) => html`<${PlayRow} key=${p.id} p=${p} playerOf=${playerOf} canEdit=${true} />`)}
              </ol>`
            : html`<p class="muted small">리시브 → 토스 → 공격을 <code>3R#5E+7A#3</code>처럼 이어서 쳐요. 하나씩 <code>5R+</code>처럼 쳐도 돼요.</p>`}
          <${DeletedPlays} plays=${todayPlays} playerOf=${playerOf} canEdit=${true} />
        </section>
      </div>
      <aside class="scout-side"><${CodeGuide} isMatch=${false} /></aside>
    </div>
  </div>`;
}

const SOURCES = [
  { id: 'practice', label: '연습' },
  { id: 'match', label: '친선경기' },
  { id: 'all', label: '모두' },
];

function ReceiveStats({ recorder }) {
  const { plays, players, matches } = useStore((s) => ({ plays: s.plays, players: s.players, matches: s.matches }));
  const today = todayKST();
  const [period, setPeriod] = useState('all');
  const [anchor, setAnchor] = useState(today);
  const [source, setSource] = useState('all');

  const liveMatchIds = useMemo(() => new Set(matches.filter((m) => !m.deleted_at).map((m) => m.id)), [matches]);
  const scoped = useMemo(
    () =>
      plays.filter(
        (p) =>
          !p.deleted_at &&
          p.kind === 'touch' &&
          p.team === 'us' &&
          (p.context === 'practice' ? source !== 'match' : source !== 'practice' && liveMatchIds.has(p.match_id)),
      ),
    [plays, source, liveMatchIds],
  );
  const list = useMemo(() => inPeriod(scoped, period, anchor), [scoped, period, anchor]);
  const linkPlays = useMemo(
    () =>
      inPeriod(
        plays.filter((p) => !p.deleted_at && (p.context === 'practice' ? source !== 'match' : source !== 'practice' && liveMatchIds.has(p.match_id))),
        period,
        anchor,
      ),
    [plays, source, liveMatchIds, period, anchor],
  );
  const counts = useMemo(() => skillCounts(list), [list]);
  const rows = useMemo(() => playerSkillRows(list, players), [list, players]);
  const insights = findInsights({ counts, rows, sources: null });

  const R = counts.R;
  const E = counts.E;
  const A = counts.A;
  const tiles = [
    { label: '좋은 리시브', ...rateParts(R.n ? (R['#'] + R['+']) / R.n : null), sub: R.n ? `리시브 ${R.n}번 중 ${R['#'] + R['+']}번` : '기록 없음', icon: 'receive' },
    { label: '좋은 토스', ...rateParts(E.n ? (E['#'] + E['+']) / E.n : null), sub: E.n ? `토스 ${E.n}번 중 ${E['#'] + E['+']}번` : '기록 없음', icon: 'target' },
    { label: '공격 득점', ...rateParts(A.n ? A['#'] / A.n : null), sub: A.n ? `공격 ${A.n}번 중 ${A['#']}번` : '기록 없음', icon: 'flame' },
    { label: '기록', value: String(list.length), unit: '개', sub: `${new Set(list.map((p) => p.practice_date)).size}일`, icon: 'chart' },
  ];

  return html`<div class="wrap receive-page">
    <${Head} current="stats" recorder=${recorder} />
    <${PeriodBar}
      period=${period}
      anchor=${anchor}
      onChange=${({ period: p, anchor: a }) => {
        setPeriod(p);
        setAnchor(a);
      }}
      extra=${html`<${Segmented} label="기록 종류" options=${SOURCES} value=${source} onChange=${setSource} />`}
    />
    ${!list.length
      ? html`<div class="card">
          <${Empty}
            icon="receive"
            title="아직 기록이 없어요"
            text=${recorder ? '리시브·토스·공격 > 기록하기에서 첫 코드를 남겨 보세요. 친선경기에서 기록한 코드도 여기에 모여요.' : '기록 담당이 코드를 남기면 여기에 통계가 나와요.'}
          >
            ${period !== 'all' ? html`<button type="button" class="btn" onClick=${() => setPeriod('all')}>누적으로 보기</button>` : null}
          </${Empty}>
        </div>`
      : html`<div class="analysis">
          <div class="tiles tiles--4">
            ${tiles.map((t) => html`<${Tile} key=${t.label} label=${t.label} value=${t.value} unit=${t.unit} sub=${t.sub} icon=${t.icon} />`)}
          </div>
          <section class="card card--pad" aria-labelledby="ins2-title">
            <h2 class="card__title" id="ins2-title"><${Icon} name="target" /> 눈에 띄는 점</h2>
            <${Insights} items=${insights} />
          </section>
          <${LinkStatsCard} plays=${linkPlays} players=${players} />
          <section class="card card--pad" aria-labelledby="team2-title">
            <div class="card__head"><h2 class="card__title" id="team2-title"><${Icon} name="chart" /> 기술별 팀 기록</h2></div>
            <${SkillTeamTable} counts=${counts} />
          </section>
          <section class="card card--pad" aria-labelledby="player2-title">
            <div class="card__head"><h2 class="card__title" id="player2-title"><${Icon} name="people" /> 선수별 기록</h2></div>
            <${PlayerSkillTable} rows=${rows} />
          </section>
        </div>`}
  </div>`;
}
