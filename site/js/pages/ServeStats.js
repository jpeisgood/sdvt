// 서브 통계 (C 등급 화면: 읽기 쉽게, 비교하기 쉽게)
// - 맨 위에 기간 탭: 날짜별 / 주간 / 월별 / 누적
// - 비율은 언제나 횟수와 함께: 62% (8/13)
// - 서브 성공률 = 인 ÷ 전체 서브, 목적타 성공률 = 목표 구역 적중 ÷ 전체 서브
// 보는 조건(기간, 날짜, 선수, 보기 방식)은 주소에 담아서 새로고침해도 그대로 보이게 한다.
import { useMemo } from 'preact/hooks';
import { html, cx } from '../lib/html.js';
import { Icon } from '../ui/icons.js';
import { Jersey, JerseyChip } from '../ui/Jersey.js';
import { ServeCourt } from '../ui/Court.js';
import { Empty, PeriodBar, Segmented, Tile, rateParts } from '../ui/common.js';
import { TrendChart } from '../ui/charts.js';
import { ServeTabs, describeServe, ShotMark, RESULT_LEGEND } from './serveShared.js';
import { useStore, canRecord } from '../data/store.js';
import { PERIODS, byDay, byPlayer, byTargetZone, inPeriod, liveServes, shiftAnchor, summarize } from '../data/stats.js';
import { COURT } from '../lib/court.js';
import { fmtKoDate, fmtMonth, fmtWeek, monthOf, schoolGrade, todayKST, weekStart } from '../lib/dates.js';
import { navigate, onLinkClick } from '../lib/router.js';
import { pct } from '../lib/util.js';

const MAX_DOTS = 1500;
const SORTS = [
  { id: 'hit', label: '목적타' },
  { id: 'in', label: '서브 성공' },
  { id: 'n', label: '서브 수' },
];

/** 62% (8/13) */
function rateText(num, den) {
  return den ? `${pct(num, den)} (${num}/${den})` : '–';
}

function periodLabel(period, anchor) {
  if (period === 'day') return fmtKoDate(anchor);
  if (period === 'week') return fmtWeek(weekStart(anchor));
  if (period === 'month') return fmtMonth(monthOf(anchor));
  return '누적';
}

/** 실패한 서브가 어디로 갔는지 */
function missBreakdown(list) {
  const r = { long: 0, left: 0, right: 0, net: 0 };
  for (const s of list) {
    if (s.result === 'net') r.net += 1;
    else if (s.result === 'out') {
      if (s.land_y < 0) r.long += 1;
      else if (s.land_x < 0) r.left += 1;
      else if (s.land_x > COURT.half) r.right += 1;
      else r.net += 1; // 네트를 넘지 못하고 우리 쪽에 떨어진 공 (기록 목록의 '네트 쪽')
    }
  }
  return r;
}

/** 비교 대상: 지난 훈련일 / 지난주 / 지난달 / (누적이면) 처음 3번과 최근 3번 */
function comparison(scoped, period, anchor) {
  if (period === 'day') {
    const prevDays = [...new Set(scoped.filter((s) => s.practice_date < anchor).map((s) => s.practice_date))].sort();
    const d = prevDays[prevDays.length - 1];
    if (!d) return null;
    return {
      title: `지난 훈련과 비교 · ${fmtKoDate(d, { weekdayName: false })}`,
      before: summarize(scoped.filter((s) => s.practice_date === d)),
      after: null,
    };
  }
  if (period === 'week' || period === 'month') {
    const before = summarize(inPeriod(scoped, period, shiftAnchor(period, anchor, -1)));
    if (!before.n) return null;
    return { title: period === 'week' ? '지난주와 비교' : '지난달과 비교', before, after: null };
  }
  const days = [...new Set(scoped.map((s) => s.practice_date))].sort();
  if (days.length < 6) return null;
  const first = new Set(days.slice(0, 3));
  const recent = new Set(days.slice(-3));
  return {
    title: '처음 3번 → 최근 3번의 훈련',
    before: summarize(scoped.filter((s) => first.has(s.practice_date))),
    after: summarize(scoped.filter((s) => recent.has(s.practice_date))),
  };
}

function Delta({ label, before, after }) {
  if (before == null || after == null) return null;
  const diff = Math.round((after - before) * 100);
  const word = diff > 0 ? '올랐어요' : diff < 0 ? '내려갔어요' : '같아요';
  return html`<div class=${cx('delta', diff > 0 && 'is-up', diff < 0 && 'is-down')}>
    <span class="delta__label">${label}</span>
    <span class="delta__value num">${diff > 0 ? '+' : ''}${diff}%p</span>
    <span class="delta__word">${Math.round(before * 100)}% → ${Math.round(after * 100)}% · ${word}</span>
  </div>`;
}

function Insights({ list, zones, cmp, sum }) {
  const qualified = zones.filter((z) => z.n >= 3);
  const best = qualified.length >= 2 ? [...qualified].sort((a, b) => b.hitRate - a.hitRate || b.n - a.n)[0] : null;
  const worst = qualified.length >= 2 ? [...qualified].sort((a, b) => a.hitRate - b.hitRate || b.n - a.n)[0] : null;
  const miss = missBreakdown(list);
  const missTotal = miss.long + miss.left + miss.right + miss.net;
  const missRows = [
    { key: 'long', label: '길게 (엔드라인 밖)', phrase: '길게 나간 서브', n: miss.long },
    { key: 'net', label: '네트', phrase: '네트에 걸린 서브', n: miss.net },
    { key: 'left', label: '왼쪽 사이드 밖', phrase: '왼쪽 사이드로 나간 서브', n: miss.left },
    { key: 'right', label: '오른쪽 사이드 밖', phrase: '오른쪽 사이드로 나간 서브', n: miss.right },
  ].filter((r) => r.n > 0);
  const top = [...missRows].sort((a, b) => b.n - a.n)[0];
  const inside = list.filter((s) => s.result === 'in');
  const deep = inside.filter((s) => s.land_y < 3).length;

  return html`<section class="card card--pad insights" aria-labelledby="ins-title">
    <div class="card__head">
      <h2 class="card__title" id="ins-title"><${Icon} name="target" /> 약점 찾기</h2>
    </div>

    ${cmp
      ? html`<div class="insights__block">
          <p class="insights__kicker">${cmp.title}</p>
          <${Delta} label="서브 성공률" before=${cmp.before.inRate} after=${(cmp.after || sum).inRate} />
          <${Delta} label="목적타 성공률" before=${cmp.before.hitRate} after=${(cmp.after || sum).hitRate} />
        </div>`
      : null}

    <div class="insights__block">
      <p class="insights__kicker">목표 구역</p>
      ${best && worst && best.zone !== worst.zone
        ? html`<ul class="insights__zones">
            <li class="is-good"><span class="zone-badge num">${best.zone}</span><span><b>가장 잘 맞힌 구역</b> ${rateText(best.hit, best.n)}</span></li>
            <li class="is-weak"><span class="zone-badge num">${worst.zone}</span><span><b>가장 어려운 구역</b> ${rateText(worst.hit, worst.n)}</span></li>
          </ul>`
        : html`<p class="muted small">여러 구역을 3번 이상씩 노려 보면 잘하는 구역과 어려운 구역을 찾아 줘요.</p>`}
    </div>

    <div class="insights__block">
      <p class="insights__kicker">실패한 서브 ${missTotal}개</p>
      ${missTotal
        ? html`<ul class="miss-bars">
            ${missRows.map(
              (r) => html`<li key=${r.key}>
                <span class="miss-bars__label">${r.label}</span>
                <span class="miss-bars__track"><span class="miss-bars__fill" style=${`transform:scaleX(${r.n / missTotal})`}></span></span>
                <span class="miss-bars__n num">${r.n}</span>
              </li>`,
            )}
          </ul>
          <p class="small insights__note">${top.phrase}가 가장 많아요 (실패의 ${pct(top.n, missTotal)}).</p>`
        : html`<p class="muted small">실패한 서브가 없어요.</p>`}
    </div>

    ${inside.length
      ? html`<div class="insights__block">
          <p class="insights__kicker">들어간 서브의 깊이</p>
          <p class="small">코트 안에 들어간 서브 중 <b>깊은 구역(1~3번)</b>이 ${rateText(deep, inside.length)}예요.</p>
        </div>`
      : null}
  </section>`;
}

function PlayerTable({ rows, sort, onSort, onPick }) {
  const sorted = [...rows].sort((a, b) => {
    if (sort === 'n') return b.n - a.n;
    const ka = sort === 'in' ? a.inRate : a.hitRate;
    const kb = sort === 'in' ? b.inRate : b.hitRate;
    return kb - ka || b.n - a.n;
  });
  return html`<section class="card card--pad" aria-labelledby="rank-title">
    <div class="card__head">
      <h2 class="card__title" id="rank-title"><${Icon} name="people" /> 선수별</h2>
      <${Segmented} label="정렬" options=${SORTS} value=${sort} onChange=${onSort} />
    </div>
    <div class="table-scroll">
      <table class="table rank-table">
        <thead>
          <tr>
            <th>선수</th>
            <th class="r">서브</th>
            <th class="r">목적타 성공</th>
            <th class="r">서브 성공</th>
            <th class="r">아웃</th>
            <th class="r">네트</th>
          </tr>
        </thead>
        <tbody>
          ${sorted.map(
            (r, i) => html`<tr key=${r.player.id} class="rank-table__row" onClick=${() => onPick(r.player.id)}>
              <td>
                <button type="button" class="rank-table__who" onClick=${(e) => { e.stopPropagation(); onPick(r.player.id); }}>
                  <span class="rank-table__rank num">${i + 1}</span>
                  <${Jersey} number=${r.player.number} name=${r.player.name} size=${30} />
                  <span>${r.player.name}</span>
                </button>
              </td>
              <td class="r num">${r.n}</td>
              <td class="r"><b>${rateText(r.hit, r.n)}</b></td>
              <td class="r">${rateText(r.inCount, r.n)}</td>
              <td class="r">${r.out}</td>
              <td class="r">${r.net}</td>
            </tr>`,
          )}
        </tbody>
      </table>
    </div>
  </section>`;
}

function DayTable({ days }) {
  const rows = [...days].reverse();
  return html`<div class="table-scroll day-table">
    <table class="table">
      <thead>
        <tr>
          <th>날짜</th>
          <th class="r">서브</th>
          <th class="r">서브 성공</th>
          <th class="r">목적타 성공</th>
        </tr>
      </thead>
      <tbody>
        ${rows.map(
          (d) => html`<tr key=${d.date}>
            <td>${fmtKoDate(d.date)}</td>
            <td class="r num">${d.n}</td>
            <td class="r">${rateText(d.inCount, d.n)}</td>
            <td class="r">${rateText(d.hit, d.n)}</td>
          </tr>`,
        )}
      </tbody>
    </table>
  </div>`;
}

export function ServeStatsPage({ route }) {
  const { players, serves, recorder } = useStore((s) => ({ players: s.players, serves: s.serves, recorder: canRecord(s) }));
  const today = todayKST();
  const q = route.query;
  const period = PERIODS.some((p) => p.id === q.period) ? q.period : 'week';
  const anchor = /^\d{4}-\d{2}-\d{2}$/.test(q.date || '') && q.date <= today ? q.date : today;
  const view = q.view === 'dots' ? 'dots' : 'zones';
  const focusZone = Number(q.zone) >= 1 && Number(q.zone) <= 9 ? Number(q.zone) : null;
  const sort = SORTS.some((s) => s.id === q.sort) ? q.sort : 'hit';
  const playerId = q.player && players.some((p) => p.id === q.player) ? q.player : null;
  const player = playerId ? players.find((p) => p.id === playerId) : null;

  function setQuery(patch) {
    const next = { ...q, ...patch };
    Object.keys(next).forEach((k) => {
      if (next[k] == null || next[k] === '') delete next[k];
    });
    if (next.date === today) delete next.date;
    const qs = new URLSearchParams(next).toString();
    navigate(`${route.path}${qs ? `?${qs}` : ''}`, { replace: true });
  }

  const all = useMemo(() => liveServes(serves), [serves]);
  const scoped = useMemo(() => (playerId ? all.filter((s) => s.player_id === playerId) : all), [all, playerId]);
  const list = useMemo(() => inPeriod(scoped, period, anchor), [scoped, period, anchor]);
  const sum = summarize(list);
  const zones = byTargetZone(list);
  const days = byDay(list);
  const cmp = comparison(scoped, period, anchor);
  const teamSum = playerId ? summarize(inPeriod(all, period, anchor)) : null;
  const rows = playerId ? [] : byPlayer(list, players);

  const dotsSource = list.filter((s) => s.result !== 'net' && (!focusZone || s.target_zone === focusZone));
  const dots = dotsSource.slice(-MAX_DOTS).map((s) => ({ id: s.id, x: s.land_x, y: s.land_y, kind: describeServe(s).kind }));
  const netCount = list.filter((s) => s.result === 'net' && (!focusZone || s.target_zone === focusZone)).length;

  const active = players.filter((p) => !p.deleted_at);
  const pickable = player && player.deleted_at ? [...active, player] : active;
  const inR = rateParts(sum.inRate);
  const hitR = rateParts(sum.hitRate);
  const playerDays = new Set(list.map((s) => s.practice_date)).size;

  return html`<div class="wrap serve-stats">
    <div class="serve-head">
      <div class="serve-head__text">
        <p class="kicker">SERVE REPORT</p>
        <h1 class="serve-head__title">서브 통계</h1>
      </div>
      ${recorder ? html`<${ServeTabs} current="stats" />` : null}
    </div>

    <${PeriodBar} period=${period} anchor=${anchor} onChange=${({ period: p, anchor: a }) => setQuery({ period: p, date: a })} />

    <section class="stats-who" aria-label="누구 기록을 볼까요">
      <div class="stats-who__list">
        <button type="button" class=${cx('team-chip', !playerId && 'is-selected')} aria-pressed=${String(!playerId)} onClick=${() => setQuery({ player: null })}>
          <span class="team-chip__icon"><${Icon} name="people" size=${24} /></span>
          <span class="team-chip__name">팀 전체</span>
        </button>
        ${pickable.map(
          (p) => html`<${JerseyChip}
            key=${p.id}
            player=${p}
            size=${40}
            selected=${p.id === playerId}
            onClick=${() => setQuery({ player: p.id === playerId ? null : p.id })}
          />`,
        )}
      </div>
    </section>

    ${player
      ? html`<div class="stats-player">
          <${Jersey} number=${player.number} name=${player.name} size=${58} selected />
          <div>
            <p class="kicker">NO. ${player.number ?? '–'} · ${player.position_main || '포지션 미정'} · ${schoolGrade(player.entry_year).label}</p>
            <h2 class="stats-player__name">${player.name}</h2>
          </div>
          ${teamSum && teamSum.n
            ? html`<p class="stats-player__vs small">팀 평균 · 서브 성공 ${pct(teamSum.inCount, teamSum.n)} · 목적타 ${pct(teamSum.hit, teamSum.n)}</p>`
            : null}
        </div>`
      : null}

    ${sum.n
      ? html`
          <div class="tiles stats-tiles">
            <${Tile} label="서브" value=${sum.n} unit="개" sub=${`${periodLabel(period, anchor)} · 훈련 ${playerDays}일`} icon="ball" />
            <${Tile} label="서브 성공률" value=${inR.value} unit=${inR.unit} sub=${`${sum.inCount}/${sum.n} 코트 안`} accent="var(--ok)" />
            <${Tile} label="목적타 성공률" value=${hitR.value} unit=${hitR.unit} sub=${`${sum.hit}/${sum.n} 목표 구역 적중`} accent="var(--team-orange)" />
            <${Tile} label="실패" value=${sum.miss} unit="개" sub=${`아웃 ${sum.out} · 네트 ${sum.net}`} accent="var(--miss)" />
          </div>

          <div class="stats-grid">
            <section class="card card--pad stats-court" aria-labelledby="court-title">
              <div class="card__head">
                <h2 class="card__title" id="court-title"><${Icon} name="target" /> ${view === 'zones' ? '목표 구역별 적중률' : focusZone ? `${focusZone}번을 노린 서브가 떨어진 곳` : '떨어진 곳'}</h2>
                <${Segmented}
                  label="코트 보기"
                  options=${[
                    { id: 'zones', label: '구역별' },
                    { id: 'dots', label: '낙하지점' },
                  ]}
                  value=${view}
                  onChange=${(v) => setQuery({ view: v === 'zones' ? null : v, zone: null })}
                />
              </div>
              ${view === 'zones'
                ? html`<${ServeCourt}
                      mode="target"
                      zoneStats=${zones}
                      onZone=${(z) => setQuery({ view: 'dots', zone: z })}
                      label="목표 구역별 적중률. 구역을 누르면 그 구역을 노린 서브가 떨어진 곳을 보여 줘요"
                    />
                    <div class="legend stats-legend">
                      <span><i style="background:#16A34A"></i>50% 이상</span>
                      <span><i style="background:#F5B700"></i>30~49%</span>
                      <span><i style="background:#E11D48"></i>30% 미만</span>
                      <span class="muted">칸 숫자: 적중/노린 수 · 칸을 누르면 낙하지점</span>
                    </div>`
                : html`<${ServeCourt}
                      mode="view"
                      target=${focusZone}
                      dots=${dots}
                      label="서브가 떨어진 곳"
                    />
                    <div class="legend stats-legend">
                      ${RESULT_LEGEND.filter((r) => r.kind !== 'net').map(
                        (r) => html`<span key=${r.kind}><${ShotMark} kind=${r.kind} mark=${r.mark} size="sm" />${r.label}</span>`,
                      )}
                      <span class="muted">네트 ${netCount}개는 코트에 표시되지 않아요</span>
                    </div>
                    ${focusZone
                      ? html`<div class="row row--wrap stats-zonepick">
                          <span class="small muted">노린 구역</span>
                          ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(
                            (z) => html`<button
                              type="button"
                              class=${cx('zone-badge zone-badge--btn num', z === focusZone && 'is-on')}
                              aria-pressed=${String(z === focusZone)}
                              onClick=${() => setQuery({ zone: z })}
                            >${z}</button>`,
                          )}
                          <button type="button" class="btn btn--sm btn--ghost" onClick=${() => setQuery({ zone: null })}>모든 구역</button>
                        </div>`
                      : null}
                    ${dotsSource.length > MAX_DOTS ? html`<p class="muted small">최근 ${MAX_DOTS}개만 표시했어요.</p>` : null}`}
            </section>

            <${Insights} list=${list} zones=${zones} cmp=${cmp} sum=${sum} />
          </div>

          ${period !== 'day'
            ? html`<section class="card card--pad" aria-labelledby="trend-title">
                <div class="card__head">
                  <h2 class="card__title" id="trend-title"><${Icon} name="chart" /> 날짜별 추이</h2>
                  <span class="muted small">${days.length}번의 훈련</span>
                </div>
                ${days.length >= 2
                  ? html`<${TrendChart} data=${days} />`
                  : html`<p class="muted small">훈련이 2번 이상 쌓이면 그래프로 보여 줘요.</p>`}
                <details class="day-details">
                  <summary>날짜별 숫자 보기</summary>
                  <${DayTable} days=${days} />
                </details>
              </section>`
            : null}

          ${!playerId && rows.length
            ? html`<${PlayerTable} rows=${rows} sort=${sort} onSort=${(v) => setQuery({ sort: v === 'hit' ? null : v })} onPick=${(id) => setQuery({ player: id })} />`
            : null}
        `
      : html`<div class="card">
          <${Empty}
            icon="chart"
            title=${`${period === 'all' ? '' : `${periodLabel(period, anchor)}에는 `}아직 서브 기록이 없어요`}
            text=${recorder ? '훈련 > 서브에서 첫 기록을 남겨 보세요.' : '기록 담당이 서브를 기록하면 여기에 통계가 나와요.'}
          >
            <div class="row row--wrap" style="justify-content:center">
              ${period !== 'all'
                ? html`<button type="button" class="btn" onClick=${() => setQuery({ period: 'all', date: null })}>누적으로 보기</button>`
                : null}
              ${recorder ? html`<a class="btn btn--primary" href="#/serve" onClick=${onLinkClick}><${Icon} name="ball" /> 기록하러 가기</a>` : null}
            </div>
          </${Empty}>
        </div>`}
  </div>`;
}
