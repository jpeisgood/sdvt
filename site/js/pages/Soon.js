// 다음 단계에서 열릴 메뉴: 무엇을 하게 되는지 미리 보여 준다
import { html } from '../lib/html.js';
import { Icon } from '../ui/icons.js';
import { Jersey } from '../ui/Jersey.js';
import { PageHead } from '../ui/common.js';
import { useStore, canRecord } from '../data/store.js';
import { onLinkClick } from '../lib/router.js';

const SOON = {
  receive: {
    kicker: 'RECEIVE · SET · ATTACK',
    title: '리시브·토스·공격',
    phase: '2단계',
    lead: '서브 리시브부터 토스, 공격까지 한 흐름으로 기록해요.',
    items: [
      ['people', '유니폼을 끌어서 1~9번 자리에 배치해요. 배치완료를 누르면 잠기고, 재배치를 누르면 다시 움직여요.'],
      ['receive', '서브 리시브는 성공 / 실패 두 버튼으로 기록해요.'],
      ['ball', '세터 토스 성공 / 실패 → 공격한 선수 → 공격 결과와 코스(코트를 탭)까지 이어서 기록해요.'],
      ['chart', '선수별 리시브·토스·공격 성공률을 날짜별, 주간, 월별, 누적으로 봐요.'],
    ],
    art: 'formation',
  },
  match: {
    kicker: 'FRIENDLY MATCH',
    title: '친선경기',
    phase: '3단계',
    lead: '점수판을 탭하며 경기를 기록하면 선수별 기록이 저절로 쌓여요.',
    items: [
      ['people', '라인업: 포지션과 서브 순서를 정해요.'],
      ['scoreboard', '세트별 점수판. 점수를 탭해서 올리고, 지금 서브하는 선수는 형광 테두리로 표시돼요.'],
      ['flame', '득점 방법을 함께 남겨요: 스파이크 / 팁 / 블로킹, 그리고 상대 실수 버튼.'],
      ['chart', '경기 중 서브도 서브 통계에 함께 들어가요.'],
    ],
    art: 'scoreboard',
  },
  feedback: {
    kicker: 'FEEDBACK ZONE',
    title: '피드백존',
    phase: '4단계',
    lead: '서로의 플레이를 보고 이야기 나누는 곳이에요.',
    items: [
      ['chat', '게시판과 댓글, 실시간 채팅 (닉네임과 프로필 사진, 작성 시각 표시)'],
      ['video', '영상 분석: 유튜브 "일부 공개" 링크를 붙이면 구간 자르기, 시점별 메모, 화면에 그리기, 느리게·반복 재생, 선수 태그를 영상 위에 겹쳐 보여 줘요.'],
      ['target', '실수한 장면에 바로 댓글을 달아 무엇을 고치면 좋을지 함께 적어요.'],
      ['cloud', '영상 파일은 유튜브에 두고 사이트에는 링크와 메모만 저장해서 무료 용량 안에서 운영해요.'],
    ],
    art: 'video',
  },
  photos: {
    kicker: 'PHOTO ZONE',
    title: '포토존',
    phase: '4단계',
    lead: '팀의 추억을 함께 모으는 앨범이에요.',
    items: [
      ['camera', '팀원 누구나 사진을 올릴 수 있어요. 올리기 전에 자동으로 알맞은 크기로 줄여요.'],
      ['photo', '훈련, 경기, 대회별로 앨범을 나눠 봐요.'],
      ['sparkle', '⭐ 표시한 사진은 홈 화면 추억 사진 슬라이드에 3초마다 나와요.'],
    ],
    art: 'photos',
  },
  tournament: {
    kicker: 'TOURNAMENT',
    title: '스포츠클럽대회',
    phase: '5단계',
    lead: '대회 날에는 유튜브 생중계처럼 경기를 함께 봐요.',
    items: [
      ['live', 'LIVE 배지와 실시간 점수, 세트 점수'],
      ['calendar', '대회 일정과 D-day'],
      ['chat', '실시간 응원 댓글'],
      ['chart', '대회까지 서브 성장 그래프'],
    ],
    art: 'live',
  },
};

function Formation({ players }) {
  const nine = players.filter((p) => !p.deleted_at).slice(0, 9);
  return html`<div class="soon-art soon-art--court" aria-hidden="true">
    <div class="soon-court">
      <span class="soon-court__net"></span>
      <span class="soon-court__attack"></span>
      <div class="soon-court__grid">
        ${Array.from({ length: 9 }, (_, i) => {
          const p = nine[i];
          return html`<span class="soon-court__spot" key=${i}>
            <span class="soon-court__no num">${i + 1}</span>
            ${p ? html`<${Jersey} number=${p.number} size=${40} />` : html`<${Jersey} size=${40} dim />`}
          </span>`;
        })}
      </div>
    </div>
    <p class="soon-art__cap">예시 배치 · 9인제</p>
  </div>`;
}

function Scoreboard({ live }) {
  return html`<div class="soon-art soon-art--board" aria-hidden="true">
    ${live ? html`<span class="live-badge"><i></i>LIVE</span>` : null}
    <div class="board">
      <div class="board__team"><img src="./assets/team-logo.png" alt="" width="54" height="44" /><span>성덕중</span></div>
      <div class="board__score num"><b>21</b><span>:</span><b>18</b></div>
      <div class="board__team"><span class="board__opp">VS</span><span>상대 팀</span></div>
    </div>
    <div class="board__sets num"><span>1세트 21-15</span><span>2세트 18-21</span><span class="is-now">3세트</span></div>
    <p class="soon-art__cap">예시 화면</p>
  </div>`;
}

function VideoArt() {
  return html`<div class="soon-art soon-art--video" aria-hidden="true">
    <div class="vid">
      <svg viewBox="0 0 320 180" class="vid__frame">
        <rect width="320" height="180" fill="#0A1C4A" />
        <rect x="40" y="96" width="240" height="70" fill="#E2803F" opacity="0.9" />
        <line x1="40" y1="96" x2="280" y2="96" stroke="#fff" stroke-width="3" />
        <path d="M110 70 Q160 30 220 78" fill="none" stroke="#C6FF00" stroke-width="4" stroke-linecap="round" stroke-dasharray="2 8" />
        <circle cx="222" cy="80" r="16" fill="none" stroke="#C6FF00" stroke-width="3" />
        <use href="#volleyball" x="100" y="58" width="20" height="20" />
        <rect x="200" y="22" width="104" height="26" rx="6" fill="#071433" opacity="0.85" />
        <text x="252" y="39" text-anchor="middle" fill="#fff" font-size="11" font-weight="700">0:42 토스가 짧아요</text>
      </svg>
      <div class="vid__bar"><span class="vid__played"></span><i style="left:34%"></i><i style="left:58%"></i><i style="left:81%"></i></div>
    </div>
    <p class="soon-art__cap">예시 화면 · 시점별 메모와 그리기</p>
  </div>`;
}

function PhotosArt() {
  return html`<div class="soon-art soon-art--photos" aria-hidden="true">
    ${['ball', 'jersey', 'court', 'ball'].map(
      (k, i) => html`<div class=${`ph ph--${i}`} key=${i}>
        ${k === 'jersey' ? html`<${Jersey} number=${i + 7} size=${64} />` : html`<svg viewBox="0 0 64 64"><use href="#volleyball" x="12" y="12" width="40" height="40" /></svg>`}
        ${i === 0 ? html`<span class="ph__star">⭐</span>` : null}
      </div>`,
    )}
    <p class="soon-art__cap">사진은 팀원이 직접 올려요</p>
  </div>`;
}

export function SoonPage({ route }) {
  const info = SOON[route.key];
  const { players, recorder } = useStore((s) => ({ players: s.players, recorder: canRecord(s) }));
  if (!info) return null;
  return html`<div class="wrap soon">
    <${PageHead}
      kicker=${info.kicker}
      title=${info.title}
      desc=${info.lead}
      actions=${html`<span class="chip chip--orange"><${Icon} name="whistle" size=${16} /> ${info.phase}에서 열려요</span>`}
    />
    <div class="soon__grid">
      <section class="card card--pad soon__art reveal" style="--i:3">
        ${info.art === 'formation' ? html`<${Formation} players=${players} />` : null}
        ${info.art === 'scoreboard' ? html`<${Scoreboard} />` : null}
        ${info.art === 'live' ? html`<${Scoreboard} live />` : null}
        ${info.art === 'video' ? html`<${VideoArt} />` : null}
        ${info.art === 'photos' ? html`<${PhotosArt} />` : null}
      </section>
      <section class="card card--pad soon__plan reveal" style="--i:4" aria-labelledby="plan-title">
        <h2 class="card__title" id="plan-title">이렇게 만들 거예요</h2>
        <ul class="plan-list">
          ${info.items.map(([icon, text], i) => html`<li key=${i}><span class="plan-list__icon"><${Icon} name=${icon} size=${20} /></span><span>${text}</span></li>`)}
        </ul>
        <div class="soon__now">
          <p class="small muted">지금은 서브 기록부터 쓸 수 있어요.</p>
          <a class="btn btn--primary" href=${recorder ? '#/serve' : '#/serve/stats'} onClick=${onLinkClick}>
            <${Icon} name="ball" /> ${recorder ? '서브 기록하러 가기' : '서브 통계 보기'}
          </a>
        </div>
      </section>
    </div>
  </div>`;
}

export function NotFoundPage() {
  return html`<div class="wrap">
    <div class="card">
      <div class="empty">
        <${Icon} name="net" stroke=${1.4} />
        <p class="empty__title">없는 화면이에요</p>
        <p class="empty__text">주소가 바뀌었거나 잘못 들어온 것 같아요.</p>
        <a class="btn btn--primary" href="#/" onClick=${onLinkClick}><${Icon} name="home" /> 홈으로</a>
      </div>
    </div>
  </div>`;
}
