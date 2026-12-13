// 포토존
// - 사진은 찍은 날짜순(최신이 위). 앨범을 만들어 묶을 수 있고, 위의 앨범 칩으로 골라 본다.
// - 팀원 누구나 올린다. 올리기 전에 휴대폰에서 긴 변 1600px로 줄인다.
// - 감독님이 ⭐ 표시한 사진은 홈 화면 슬라이드에 나온다.
// - 사진에 나온 선수를 태그하면 락커룸 그 선수 프로필에서도 보인다.
import { useEffect, useMemo, useState } from 'preact/hooks';
import { html, cx } from '../lib/html.js';
import { Icon } from '../ui/icons.js';
import { Jersey } from '../ui/Jersey.js';
import { Empty, PageHead, Sheet } from '../ui/common.js';
import { Author, Comments, whenText } from '../ui/Comments.js';
import { FeedbackNotReady } from './Feedback.js';
import { useStore, isAdmin } from '../data/store.js';
import {
  byPhotoDate,
  createAlbum,
  deleteAlbum,
  deletePhoto,
  fileDate,
  livePhotos,
  myId,
  renameAlbum,
  setPhotoStar,
  toggleLike,
  updatePhoto,
  uploadPhotos,
  useAuthorOf,
  usePhotoUrls,
} from '../data/feed.js';
import { fmtKoDate, toKSTDate, todayKST } from '../lib/dates.js';
import { navigate } from '../lib/router.js';

const ALL = 'all';
const NO_ALBUM = 'none';

export function PhotosPage({ route }) {
  const { photos, albums, players, likes, comments, ready, loaded, me, admin } = useStore((s) => ({
    photos: s.photos,
    albums: s.albums,
    players: s.players,
    likes: s.likes,
    comments: s.comments,
    ready: s.feedReady,
    loaded: s.feedLoaded,
    me: myId(s),
    admin: isAdmin(s),
  }));
  const albumParam = route.query.album || ALL;
  const playerParam = route.query.player || null;
  const [starOnly, setStarOnly] = useState(false);
  const [viewing, setViewing] = useState(null); // 사진 id
  const [uploading, setUploading] = useState(false);
  const [albumForm, setAlbumForm] = useState(null); // null | 'new' | album

  const liveAlbums = albums.filter((a) => !a.deleted_at);
  const albumIds = new Set(liveAlbums.map((a) => a.id));
  const all = livePhotos(photos).sort(byPhotoDate);
  const album = liveAlbums.find((a) => a.id === albumParam) || null;
  const player = playerParam ? players.find((p) => p.id === playerParam) : null;

  const list = all.filter((p) => {
    if (albumParam === NO_ALBUM && p.album_id && albumIds.has(p.album_id)) return false;
    if (album && p.album_id !== album.id) return false;
    if (starOnly && !p.starred) return false;
    if (player && !(p.player_ids || []).includes(player.id)) return false;
    return true;
  });
  const urls = usePhotoUrls(list.map((p) => p.path));

  const days = useMemo(() => {
    const map = new Map();
    for (const p of list) {
      if (!map.has(p.taken_date)) map.set(p.taken_date, []);
      map.get(p.taken_date).push(p);
    }
    return [...map.entries()];
  }, [list]);

  const likeCount = (id) => likes.filter((l) => l.photo_id === id).length;
  const commentCount = (id) => comments.filter((c) => c.photo_id === id && !c.deleted_at).length;
  const go = (q) => {
    const params = new URLSearchParams();
    const next = { album: albumParam, player: playerParam, ...q };
    if (next.album && next.album !== ALL) params.set('album', next.album);
    if (next.player) params.set('player', next.player);
    const qs = params.toString();
    navigate(`#/photos${qs ? `?${qs}` : ''}`, { replace: true });
  };
  const albumCount = (id) => all.filter((p) => p.album_id === id).length;
  const looseCount = all.filter((p) => !p.album_id || !albumIds.has(p.album_id)).length;
  const viewIndex = viewing ? list.findIndex((p) => p.id === viewing) : -1;

  return html`<div class="wrap photos-page">
    <${PageHead}
      kicker="PHOTO ZONE"
      title="포토존"
      desc="훈련과 경기의 순간을 모아요. 감독님이 ⭐ 표시한 사진은 홈 화면 슬라이드에 나와요."
      actions=${html`
        <button type="button" class="btn btn--accent" disabled=${!ready} onClick=${() => setUploading(true)}>
          <${Icon} name="upload" /> 사진 올리기
        </button>
        <button type="button" class="btn" disabled=${!ready} onClick=${() => setAlbumForm('new')}>
          <${Icon} name="album" /> 앨범 만들기
        </button>`}
    />

    ${!ready ? html`<${FeedbackNotReady} />` : null}

    <div class="album-bar reveal" style="--i:3" role="group" aria-label="앨범">
      <button type="button" class=${cx('album-chip', albumParam === ALL && 'is-active')} onClick=${() => go({ album: ALL })}>
        <${Icon} name="photo" size=${17} /> 전체 사진 <span class="album-chip__n tabular">${all.length}</span>
      </button>
      ${liveAlbums
        .slice()
        .sort((a, b) => {
          const da = a.album_date || toKSTDate(new Date(a.created_at));
          const db = b.album_date || toKSTDate(new Date(b.created_at));
          return da !== db ? (da < db ? 1 : -1) : a.created_at < b.created_at ? 1 : -1;
        })
        .map(
          (a) => html`<button type="button" key=${a.id} class=${cx('album-chip', albumParam === a.id && 'is-active')} onClick=${() => go({ album: a.id })}>
            <${Icon} name="album" size=${17} /> ${a.title} <span class="album-chip__n tabular">${albumCount(a.id)}</span>
          </button>`,
        )}
      ${liveAlbums.length && looseCount
        ? html`<button type="button" class=${cx('album-chip album-chip--soft', albumParam === NO_ALBUM && 'is-active')} onClick=${() => go({ album: NO_ALBUM })}>
            앨범 없는 사진 <span class="album-chip__n tabular">${looseCount}</span>
          </button>`
        : null}
    </div>

    <div class="photos-filter">
      <label class="check-line">
        <input type="checkbox" checked=${starOnly} onChange=${(e) => setStarOnly(e.currentTarget.checked)} />
        <span><${Icon} name="star" size=${16} /> 홈 슬라이드 사진만</span>
      </label>
      ${player
        ? html`<span class="chip chip--line photos-filter__tag">
            <${Jersey} number=${player.number} size=${22} /> ${player.number}번 ${player.name} 태그
            <button type="button" class="btn btn--ghost btn--sm btn--icon" aria-label="선수 태그 거르기 끄기" onClick=${() => go({ player: null })}><${Icon} name="close" size=${14} /></button>
          </span>`
        : null}
      ${album && (album.created_by === me || admin)
        ? html`<span class="photos-filter__album">
            <button type="button" class="btn btn--ghost btn--sm" onClick=${() => setAlbumForm(album)}><${Icon} name="edit" size=${16} /> 앨범 이름</button>
            <button
              type="button"
              class="btn btn--ghost btn--sm"
              onClick=${() => {
                if (window.confirm(`'${album.title}' 앨범을 지울까요? 사진은 지워지지 않고 '앨범 없는 사진'으로 옮겨져요.`)) {
                  deleteAlbum(album.id);
                  go({ album: ALL });
                }
              }}
            >
              <${Icon} name="trash" size=${16} /> 앨범 지우기
            </button>
          </span>`
        : null}
    </div>

    ${!loaded
      ? html`<p class="muted">불러오는 중…</p>`
      : !list.length
        ? html`<${Empty}
            icon="camera"
            title=${all.length ? '조건에 맞는 사진이 없어요.' : '아직 올린 사진이 없어요.'}
            text=${all.length ? '앨범이나 거르기를 바꿔 보세요.' : '훈련이나 경기 사진을 올려 보세요. 얼굴이 나온 사진은 본인이 괜찮다고 한 것만 올려요.'}
          />`
        : html`<div class="photo-days">
            ${days.map(
              ([date, items]) => html`<section class="photo-day" key=${date}>
                <header class="photo-day__head">
                  <h2>${fmtKoDate(date, { year: date.slice(0, 4) !== todayKST().slice(0, 4) })}</h2>
                  <span class="muted small">${items.length}장</span>
                </header>
                <div class="photo-grid">
                  ${items.map(
                    (p) => html`<button type="button" key=${p.id} class="photo-tile" onClick=${() => setViewing(p.id)} aria-label=${`${fmtKoDate(p.taken_date)} 사진${p.caption ? `: ${p.caption}` : ''}`}>
                      ${urls[p.path]
                        ? html`<img src=${urls[p.path]} alt="" loading="lazy" decoding="async" />`
                        : html`<span class="photo-tile__ph"><${Icon} name="photo" size=${28} /></span>`}
                      ${p.starred ? html`<span class="photo-tile__star" title="홈 슬라이드"><${Icon} name="star" size=${15} /></span>` : null}
                      ${p._sync === 'pending' ? html`<span class="photo-tile__sync">저장 중</span>` : null}
                      <span class="photo-tile__meta">
                        <span><${Icon} name="heart" size=${14} /> ${likeCount(p.id)}</span>
                        ${commentCount(p.id) ? html`<span><${Icon} name="chat" size=${14} /> ${commentCount(p.id)}</span>` : null}
                      </span>
                    </button>`,
                  )}
                </div>
              </section>`,
            )}
          </div>`}

    ${viewIndex !== -1
      ? html`<${PhotoViewer}
          key=${viewing}
          photo=${list[viewIndex]}
          url=${urls[list[viewIndex].path]}
          hasPrev=${viewIndex > 0}
          hasNext=${viewIndex < list.length - 1}
          onPrev=${() => setViewing(list[viewIndex - 1].id)}
          onNext=${() => setViewing(list[viewIndex + 1].id)}
          onClose=${() => setViewing(null)}
        />`
      : null}
    ${uploading ? html`<${UploadSheet} defaultAlbum=${album?.id || null} onClose=${() => setUploading(false)} />` : null}
    ${albumForm
      ? html`<${AlbumForm}
          album=${albumForm === 'new' ? null : albumForm}
          onClose=${(id) => {
            setAlbumForm(null);
            if (id) go({ album: id });
          }}
        />`
      : null}
  </div>`;
}

// ---------------------------------------------------------------------------
// 사진 크게 보기
// ---------------------------------------------------------------------------
function PhotoViewer({ photo, url, hasPrev, hasNext, onPrev, onNext, onClose }) {
  const { likes, albums, players, me, admin } = useStore((s) => ({
    likes: s.likes,
    albums: s.albums,
    players: s.players,
    me: myId(s),
    admin: isAdmin(s),
  }));
  const authorOf = useAuthorOf();
  const [editing, setEditing] = useState(false);
  const liked = likes.some((l) => l.photo_id === photo.id && l.user_id === me);
  const likeN = likes.filter((l) => l.photo_id === photo.id).length;
  const album = albums.find((a) => a.id === photo.album_id && !a.deleted_at);
  const tagged = (photo.player_ids || []).map((id) => players.find((p) => p.id === id)).filter(Boolean);
  const canEdit = photo.uploaded_by === me || admin;

  useEffect(() => {
    const onKey = (e) => {
      if (editing || e.target.closest?.('input, textarea, select')) return;
      if (e.key === 'ArrowLeft' && hasPrev) onPrev();
      if (e.key === 'ArrowRight' && hasNext) onNext();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editing, hasPrev, hasNext]);

  return html`<${Sheet} title=${fmtKoDate(photo.taken_date, { year: photo.taken_date.slice(0, 4) !== todayKST().slice(0, 4) })} onClose=${onClose} wide>
    <div class="viewer">
      <figure class="viewer__stage">
        ${url ? html`<img src=${url} alt=${photo.caption || '팀 사진'} decoding="async" />` : html`<span class="photo-tile__ph"><${Icon} name="photo" size=${40} /></span>`}
        ${hasPrev ? html`<button type="button" class="viewer__nav viewer__nav--prev" aria-label="이전 사진" onClick=${onPrev}><${Icon} name="left" /></button>` : null}
        ${hasNext ? html`<button type="button" class="viewer__nav viewer__nav--next" aria-label="다음 사진" onClick=${onNext}><${Icon} name="right" /></button>` : null}
      </figure>

      <div class="viewer__bar">
        <button type="button" class=${cx('like-btn', liked && 'is-on')} aria-pressed=${String(liked)} onClick=${() => toggleLike(photo.id)}>
          <${Icon} name="heart" size=${20} /> <span class="tabular">${likeN}</span>
        </button>
        ${admin
          ? html`<button type="button" class=${cx('btn btn--sm', photo.starred ? 'btn--accent' : '')} aria-pressed=${String(photo.starred)} onClick=${() => setPhotoStar(photo.id, !photo.starred)}>
              <${Icon} name="star" size=${16} /> ${photo.starred ? '홈 슬라이드에서 빼기' : '홈 슬라이드에 넣기'}
            </button>`
          : photo.starred
            ? html`<span class="chip chip--orange"><${Icon} name="star" size=${14} /> 홈 슬라이드</span>`
            : null}
        <span class="viewer__spacer"></span>
        ${canEdit && !editing
          ? html`<button type="button" class="btn btn--ghost btn--sm" onClick=${() => setEditing(true)}><${Icon} name="edit" size=${16} /> 고치기</button>
              <button
                type="button"
                class="btn btn--ghost btn--sm btn--icon"
                aria-label="사진 지우기"
                onClick=${() => {
                  if (window.confirm('이 사진을 지울까요?')) {
                    deletePhoto(photo.id);
                    onClose();
                  }
                }}
              >
                <${Icon} name="trash" size=${16} />
              </button>`
          : null}
      </div>

      ${editing
        ? html`<${PhotoEditForm} photo=${photo} onDone=${() => setEditing(false)} />`
        : html`<div class="viewer__info">
            ${photo.caption ? html`<p class="viewer__caption">${photo.caption}</p>` : null}
            <${Author} info=${authorOf(photo.uploaded_by)} size=${28} sub=${`${whenText(photo.created_at)}에 올림`} />
            ${album ? html`<p class="small"><${Icon} name="album" size=${15} /> 앨범 <b>${album.title}</b></p>` : null}
            ${tagged.length
              ? html`<div class="viewer__tags" aria-label="사진에 나온 선수">
                  ${tagged.map(
                    (p) => html`<a key=${p.id} class="tag-chip" href=${`#/locker/${encodeURIComponent(p.id)}`}>
                      <${Jersey} number=${p.number} size=${24} /> ${p.name}
                    </a>`,
                  )}
                </div>`
              : null}
          </div>`}

      <div class="viewer__comments">
        <h3 class="viewer__h">댓글</h3>
        <${Comments} target=${{ photo_id: photo.id }} />
      </div>
    </div>
  <//>`;
}

function PhotoEditForm({ photo, onDone }) {
  const { albums, players } = useStore((s) => ({ albums: s.albums, players: s.players }));
  const [f, setF] = useState(() => ({
    caption: photo.caption || '',
    taken_date: photo.taken_date,
    album_id: photo.album_id || '',
    player_ids: photo.player_ids || [],
  }));
  function save(e) {
    e.preventDefault();
    updatePhoto(photo.id, { ...f, album_id: f.album_id || null });
    onDone();
  }
  return html`<form class="photo-form" onSubmit=${save}>
    <${PhotoFields} f=${f} setF=${setF} albums=${albums} players=${players} />
    <div class="row">
      <button type="button" class="btn" onClick=${onDone}>취소</button>
      <button type="submit" class="btn btn--primary"><${Icon} name="check" /> 저장</button>
    </div>
  </form>`;
}

/** 설명·날짜·앨범·선수 태그 입력 (올리기와 고치기 공용) */
function PhotoFields({ f, setF, albums, players, dateOptional }) {
  const live = albums.filter((a) => !a.deleted_at);
  const active = players.filter((p) => !p.deleted_at);
  const toggleTag = (id) =>
    setF((prev) => ({
      ...prev,
      player_ids: prev.player_ids.includes(id) ? prev.player_ids.filter((x) => x !== id) : [...prev.player_ids, id],
    }));
  return html`
    <label class="field">
      <span class="field__label">설명 <span class="field__hint">선택 · 200자</span></span>
      <input class="input" type="text" maxlength="200" placeholder="예) 친선경기 끝나고 다 같이" value=${f.caption} onInput=${(e) => setF((p) => ({ ...p, caption: e.currentTarget.value }))} />
    </label>
    <div class="photo-form__two">
      <label class="field">
        <span class="field__label">사진 날짜 ${dateOptional ? html`<span class="field__hint">비우면 파일 날짜</span>` : null}</span>
        <input class="input" type="date" max=${todayKST()} required=${!dateOptional} value=${f.taken_date || ''} onInput=${(e) => setF((p) => ({ ...p, taken_date: e.currentTarget.value }))} />
      </label>
      <label class="field">
        <span class="field__label">앨범</span>
        <select class="select" value=${f.album_id} onChange=${(e) => setF((p) => ({ ...p, album_id: e.currentTarget.value }))}>
          <option value="">앨범 없음</option>
          ${live.map((a) => html`<option key=${a.id} value=${a.id}>${a.title}</option>`)}
          ${f.newAlbum !== undefined ? html`<option value="__new">+ 새 앨범 만들기</option>` : null}
        </select>
      </label>
    </div>
    ${f.album_id === '__new'
      ? html`<label class="field">
          <span class="field__label">새 앨범 이름</span>
          <input class="input" type="text" maxlength="40" placeholder="예) 12월 친선경기" value=${f.newAlbum} onInput=${(e) => setF((p) => ({ ...p, newAlbum: e.currentTarget.value }))} />
        </label>`
      : null}
    <div class="field">
      <span class="field__label">사진에 나온 선수 <span class="field__hint">${f.player_ids.length ? `${f.player_ids.length}명` : '선택'}</span></span>
      <div class="tag-pick" role="group" aria-label="사진에 나온 선수">
        ${active.map(
          (p) => html`<button type="button" key=${p.id} class=${cx('tag-pick__item', f.player_ids.includes(p.id) && 'is-on')} aria-pressed=${String(f.player_ids.includes(p.id))} onClick=${() => toggleTag(p.id)}>
            <${Jersey} number=${p.number} size=${30} selected=${f.player_ids.includes(p.id)} />
            <span>${p.name}</span>
          </button>`,
        )}
      </div>
    </div>`;
}

// ---------------------------------------------------------------------------
// 사진 올리기
// ---------------------------------------------------------------------------
function UploadSheet({ defaultAlbum, onClose }) {
  const { albums, players } = useStore((s) => ({ albums: s.albums, players: s.players }));
  const [files, setFiles] = useState([]);
  const [previews, setPreviews] = useState([]);
  const [busy, setBusy] = useState(null); // {done, total}
  const [f, setF] = useState({ caption: '', taken_date: '', album_id: defaultAlbum || '', player_ids: [], newAlbum: '' });

  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews]);

  function pick(e) {
    const chosen = [...(e.currentTarget.files || [])].filter((x) => x.type.startsWith('image/'));
    e.currentTarget.value = '';
    if (!chosen.length) return;
    const next = [...files, ...chosen].slice(0, 30);
    setFiles(next);
    setPreviews(next.map((x) => URL.createObjectURL(x)));
  }
  function removeAt(i) {
    const next = files.filter((_, k) => k !== i);
    setFiles(next);
    setPreviews(next.map((x) => URL.createObjectURL(x)));
  }

  async function submit(e) {
    e.preventDefault();
    if (!files.length || busy) return;
    let albumId = f.album_id || null;
    if (albumId === '__new') {
      albumId = createAlbum(f.newAlbum);
      if (!albumId) return;
    }
    setBusy({ done: 0, total: files.length });
    const res = await uploadPhotos(files, { ...f, album_id: albumId, taken_date: f.taken_date || null }, (done, total) => setBusy({ done, total }));
    setBusy(null);
    if (res.ok && !res.failed) onClose();
    else if (res.failed) {
      // 실패한 것만 남기지는 못하므로(순서가 섞일 수 있음) 다시 고를 수 있게 비운다
      setFiles([]);
      setPreviews([]);
    }
  }

  const dates = [...new Set(files.map(fileDate))];

  return html`<${Sheet}
    title="사진 올리기"
    onClose=${busy ? () => {} : onClose}
    footer=${html`<button type="submit" form="upload-form" class="btn btn--accent btn--lg btn--block" disabled=${!files.length || Boolean(busy) || (f.album_id === '__new' && !f.newAlbum.trim())}>
      <${Icon} name="upload" /> ${busy ? `올리는 중… ${Math.min(busy.done + 1, busy.total)}/${busy.total}` : files.length ? `${files.length}장 올리기` : '사진을 골라 주세요'}
    </button>`}
  >
    <form id="upload-form" class="photo-form" onSubmit=${submit}>
      <label class="upload-drop">
        <input type="file" accept="image/*" multiple onChange=${pick} disabled=${Boolean(busy)} />
        <${Icon} name="camera" size=${28} />
        <span><b>사진 고르기</b> (한 번에 30장까지)</span>
        <span class="muted small">올리기 전에 크기를 줄여서 데이터를 아껴요.</span>
      </label>
      ${previews.length
        ? html`<div class="upload-previews">
            ${previews.map(
              (u, i) => html`<div class="upload-preview" key=${u}>
                <img src=${u} alt="" />
                ${!busy ? html`<button type="button" aria-label="빼기" onClick=${() => removeAt(i)}><${Icon} name="close" size=${14} /></button>` : null}
              </div>`,
            )}
          </div>
          ${!f.taken_date && dates.length
            ? html`<p class="muted small">사진 날짜: ${dates.length === 1 ? fmtKoDate(dates[0]) : `파일마다 다름 (${dates.length}일)`} · 아래에서 한 날짜로 바꿀 수 있어요.</p>`
            : null}`
        : null}
      <${PhotoFields} f=${f} setF=${setF} albums=${albums} players=${players} dateOptional />
      <p class="consent-note">
        <${Icon} name="shield" size=${16} />
        <span>얼굴이 나온 사진은 그 친구가 괜찮다고 한 것만 올려요. 사진은 로그인한 팀원만 볼 수 있어요.</span>
      </p>
    </form>
  <//>`;
}

// ---------------------------------------------------------------------------
// 앨범 만들기 / 이름 고치기
// ---------------------------------------------------------------------------
function AlbumForm({ album, onClose }) {
  const [title, setTitle] = useState(album?.title || '');
  const [date, setDate] = useState(album?.album_date || '');
  function submit(e) {
    e.preventDefault();
    if (album) {
      renameAlbum(album.id, title);
      onClose(null);
    } else {
      const id = createAlbum(title, date || null);
      if (id) onClose(id);
    }
  }
  return html`<${Sheet}
    title=${album ? '앨범 이름 고치기' : '앨범 만들기'}
    onClose=${() => onClose(null)}
    footer=${html`<button type="submit" form="album-form" class="btn btn--primary btn--lg btn--block" disabled=${!title.trim()}>
      <${Icon} name="check" /> ${album ? '저장' : '앨범 만들기'}
    </button>`}
  >
    <form id="album-form" class="photo-form" onSubmit=${submit}>
      <label class="field">
        <span class="field__label">앨범 이름</span>
        <input class="input" type="text" maxlength="40" required placeholder="예) 12월 친선경기, 겨울 훈련" value=${title} onInput=${(e) => setTitle(e.currentTarget.value)} />
      </label>
      ${!album
        ? html`<label class="field">
            <span class="field__label">날짜 <span class="field__hint">선택</span></span>
            <input class="input" type="date" value=${date} onInput=${(e) => setDate(e.currentTarget.value)} />
          </label>
          <p class="muted small">앨범을 만든 다음 사진을 올리면 이 앨범에 들어가요. 이미 올린 사진은 사진을 열고 '고치기'에서 앨범을 바꿀 수 있어요.</p>`
        : null}
    </form>
  <//>`;
}

// ---------------------------------------------------------------------------
// 다른 화면에서 쓰는 부품
// ---------------------------------------------------------------------------
/** 락커룸 선수 프로필: 태그된 사진 */
export function TaggedPhotos({ player }) {
  const photos = useStore((s) => s.photos);
  const list = livePhotos(photos)
    .filter((p) => (p.player_ids || []).includes(player.id))
    .sort(byPhotoDate);
  const urls = usePhotoUrls(list.slice(0, 6).map((p) => p.path));
  if (!list.length) return null;
  return html`<div class="tagged-photos">
    <div class="section-title"><h3>함께 찍힌 사진</h3><span class="kicker">PHOTO</span></div>
    <div class="tagged-photos__grid">
      ${list.slice(0, 6).map(
        (p) => html`<a key=${p.id} class="tagged-photos__item" href=${`#/photos?player=${encodeURIComponent(player.id)}`}>
          ${urls[p.path] ? html`<img src=${urls[p.path]} alt="" loading="lazy" decoding="async" />` : null}
        </a>`,
      )}
    </div>
    <a class="btn btn--block" href=${`#/photos?player=${encodeURIComponent(player.id)}`}><${Icon} name="camera" /> 사진 ${list.length}장 모두 보기</a>
  </div>`;
}

/** 홈 슬라이드에 쓸 ⭐ 사진 (최근에 ⭐한 순서) */
export function useStarredPhotos() {
  const photos = useStore((s) => s.photos);
  const list = livePhotos(photos)
    .filter((p) => p.starred)
    .sort((a, b) => ((a.starred_at || '') < (b.starred_at || '') ? 1 : -1))
    .slice(0, 24);
  const urls = usePhotoUrls(list.map((p) => p.path));
  return list.filter((p) => urls[p.path]).map((p) => ({ id: p.id, url: urls[p.path], caption: p.caption }));
}
