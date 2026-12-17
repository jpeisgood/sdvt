// 미리보기 모드 저장소 (Supabase를 연결하기 전)
// - 어디에도 저장하지 않는다(브라우저 저장소도 쓰지 않음). 새로고침하면 처음 상태로 돌아간다.
// - 자료는 두 가지:
//   1) 우리 팀 명단: 이 컴퓨터의 private/roster-2026.json (GitHub에 올리지 않는 파일)
//      실제 학생 이름에는 가짜 기록을 만들지 않는다. 기록은 비어 있다.
//   2) 샘플 기록: 만들어 낸 이름과 기록. 화면에 '샘플'로 표시한다.
import { addDays, todayKST, weekday } from '../lib/dates.js';
import { zoneCenter } from '../lib/court.js';
import { mulberry32, uuid } from '../lib/util.js';
import { CONFIG } from '../config.js';

const SAMPLE_PLAYERS = [
  { name: '하윤서', number: 1, position_main: '세터', position_sub: null, entry_year: 2025, birth_date: '2012-04-17', height_cm: 160, debut_year: 2025, specialty: '빠르고 낮은 토스', sigma: [1.7, 1.15], net: 0.05 },
  { name: '박서연', number: 3, position_main: '센터', position_sub: '앞차', entry_year: 2024, birth_date: '2011-09-02', height_cm: 171, debut_year: 2025, specialty: '속공, 블로킹', sigma: [1.9, 1.35], net: 0.07 },
  { name: '이지우', number: 4, position_main: '레프트', position_sub: null, entry_year: 2024, birth_date: '2011-01-23', height_cm: 166, debut_year: 2025, specialty: '강한 스파이크 서브', sigma: [2.2, 1.6], net: 0.09 },
  { name: '김하은', number: 5, position_main: '라이트', position_sub: null, entry_year: 2025, birth_date: '2012-07-30', height_cm: 163, debut_year: 2025, specialty: '플로터 서브', sigma: [1.5, 1.0], net: 0.04 },
  { name: '최예린', number: 7, position_main: '앞차', position_sub: '센터', entry_year: 2024, birth_date: '2011-05-11', height_cm: 168, debut_year: 2025, specialty: '블로킹 타이밍', sigma: [2.0, 1.5], net: 0.08 },
  { name: '정다인', number: 8, position_main: '백차', position_sub: null, entry_year: 2025, birth_date: '2012-11-08', height_cm: 158, debut_year: 2025, specialty: '디그, 커버', sigma: [1.8, 1.4], net: 0.06 },
  { name: '오수아', number: 9, position_main: 'A', position_sub: '레프트', entry_year: 2025, birth_date: '2012-02-14', height_cm: 164, debut_year: 2025, specialty: '페인트(팁) 공격', sigma: [1.9, 1.3], net: 0.06 },
  { name: '한지민', number: 10, position_main: '레프트백', position_sub: null, entry_year: 2026, birth_date: '2013-06-03', height_cm: 155, debut_year: 2026, specialty: '안정적인 리시브', sigma: [2.3, 1.55], net: 0.1 },
  { name: '윤채원', number: 11, position_main: '센터백', position_sub: null, entry_year: 2024, birth_date: '2011-12-19', height_cm: 162, debut_year: 2025, specialty: '리시브 리더', sigma: [1.6, 1.05], net: 0.04 },
  { name: '강나연', number: 12, position_main: '라이트백', position_sub: null, entry_year: 2026, birth_date: '2013-03-27', height_cm: 157, debut_year: 2026, specialty: '끈질긴 수비', sigma: [2.4, 1.7], net: 0.1 },
  { name: '임소율', number: 14, position_main: '레프트', position_sub: '레프트백', entry_year: 2025, birth_date: '2012-08-21', height_cm: 165, debut_year: 2025, specialty: '긴 서브', sigma: [2.0, 1.4], net: 0.07 },
  { name: '송가은', number: 17, position_main: '센터', position_sub: null, entry_year: 2026, birth_date: '2013-10-05', height_cm: 167, debut_year: 2026, specialty: '높은 타점', sigma: [2.5, 2.0], net: 0.11 },
];

// 훈련 요일: 월·화·목
const TRAINING_WEEKDAYS = new Set([1, 2, 4]);

function gaussian(rand) {
  let u = 0;
  let v = 0;
  while (u === 0) u = rand();
  while (v === 0) v = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function trainingDaysBackFrom(today, weeks) {
  const days = [];
  for (let i = weeks * 7; i >= 0; i -= 1) {
    const d = addDays(today, -i);
    if (TRAINING_WEEKDAYS.has(weekday(d))) days.push(d);
  }
  return days;
}

function kstIso(dateStr, hh, mm, ss = 0) {
  // 한국 시간 → UTC ISO 문자열
  const t = new Date(`${dateStr}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}+09:00`);
  return t.toISOString();
}

export function generateSampleData(today = todayKST()) {
  const rand = mulberry32(20250301);
  const players = SAMPLE_PLAYERS.map((p, i) => ({
    id: `sample-${String(i + 1).padStart(2, '0')}`,
    name: p.name,
    number: p.number,
    entry_year: p.entry_year,
    birth_date: p.birth_date,
    height_cm: p.height_cm,
    team_name: '성덕중학교 배구부',
    debut_year: p.debut_year,
    specialty: p.specialty,
    position_main: p.position_main,
    position_sub: p.position_sub,
    photo_path: null,
    created_at: `${p.debut_year}-03-02T08:00:00.000Z`,
    updated_at: `${p.debut_year}-03-02T08:00:00.000Z`,
    deleted_at: null,
    _skill: { sigma: p.sigma, net: p.net },
  }));

  let days = trainingDaysBackFrom(today, 7);
  // 오늘이 훈련일이 아니면 마지막 훈련일까지만
  days = days.filter((d) => d <= today);
  const lastIdx = days.length - 1;

  // 결석 시나리오: 정다인 최근 3번 연속 결석, 송가은 최근 5번 연속 결석
  const streakAbsent = { 'sample-06': 3, 'sample-12': 5 };

  const attendance = [];
  const serves = [];

  days.forEach((date, t) => {
    const progress = lastIdx > 0 ? t / lastIdx : 1;
    const fromEnd = lastIdx - t; // 0 = 가장 최근 훈련일
    const isToday = date === today;
    const present = [];

    players.forEach((p) => {
      let here = rand() > 0.08;
      const streak = streakAbsent[p.id];
      if (streak && fromEnd < streak) here = false;
      if (streak && fromEnd === streak) here = true;
      if (isToday && !streak) here = true;
      attendance.push({
        practice_date: date,
        player_id: p.id,
        present: here,
        recorded_by: 'demo',
        updated_at: kstIso(date, 16, 40),
      });
      if (here) present.push(p);
    });

    // 오늘은 연습이 진행 중인 것처럼 일부 선수만 기록
    const servers = isToday ? present.slice(0, 5) : present;
    let minute = 10;
    servers.forEach((p) => {
      const count = 5 + Math.floor(rand() * 6);
      const [s0, s1] = p._skill.sigma;
      const sigma = s0 + (s1 - s0) * progress;
      const netRate = p._skill.net * (1.15 - 0.4 * progress);
      for (let k = 0; k < count; k += 1) {
        const target = 1 + Math.floor(rand() * 9);
        minute += rand() < 0.5 ? 0 : 1;
        const occurred = kstIso(date, 17, Math.min(59, minute), Math.floor(rand() * 60));
        const base = {
          id: uuid(),
          player_id: p.id,
          practice_date: date,
          occurred_at: occurred,
          context: 'practice',
          match_id: null,
          target_zone: target,
          recorded_by: 'demo',
          created_at: occurred,
          updated_at: occurred,
          deleted_at: null,
          deleted_by: null,
        };
        if (rand() < netRate) {
          serves.push({ ...base, result: 'net', land_x: null, land_y: null });
          continue;
        }
        const c = zoneCenter(target);
        const deep = target <= 3 ? -0.35 * sigma : 0; // 깊은 구역을 노리면 길게 나가는 경향
        let x = c.x + gaussian(rand) * sigma * 0.85;
        let y = c.y + deep + gaussian(rand) * sigma;
        x = Math.max(-2.8, Math.min(11.8, x));
        y = Math.max(-3.3, y);
        if (y > 9) {
          serves.push({ ...base, result: 'net', land_x: null, land_y: null });
          continue;
        }
        x = Math.round(x * 100) / 100;
        y = Math.round(y * 100) / 100;
        const inside = x >= 0 && x <= 9 && y >= 0 && y <= 9;
        serves.push({ ...base, result: inside ? 'in' : 'out', land_x: x, land_y: y });
      }
    });
  });

  serves.sort((a, b) => (a.occurred_at < b.occurred_at ? -1 : 1));
  players.forEach((p) => delete p._skill);
  return { players, attendance, serves };
}

// 미리보기용 계정 (실제 학생과 연결하지 않음)
const DEMO_MEMBERS = [
  { id: 'demo-admin', username: 'coach', display_name: '감독님', role: 'admin', active: true, player_id: null, created_at: '2025-03-02T08:00:00Z' },
  { id: 'demo-recorder', username: 'record01', display_name: '기록 담당 학생', role: 'recorder', active: true, player_id: null, created_at: '2025-03-03T08:00:00Z' },
  { id: 'demo-member', username: 'player01', display_name: '선수 학생', role: 'member', active: true, player_id: null, created_at: '2025-03-03T09:00:00Z' },
];

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------------------
// 피드백존·포토존 샘플 (샘플 기록 자료에서만. 실제 명단에는 가짜 글을 만들지 않는다)
// ---------------------------------------------------------------------------
const SAMPLE_PHOTO_ART = [
  ['#1F4FD1', '#0E2A6E', '서브 연습'],
  ['#E2803F', '#B85A1F', '리시브 훈련'],
  ['#2459A8', '#0E2A6E', '친선경기'],
  ['#16A34A', '#0F5C2E', '단체 사진'],
  ['#FF7A1A', '#C2410C', '블로킹'],
  ['#0E2A6E', '#1F4FD1', '스트레칭'],
  ['#475569', '#0F172A', '체육관'],
];

function samplePhotoSvg(i) {
  const [a, b, label] = SAMPLE_PHOTO_ART[i % SAMPLE_PHOTO_ART.length];
  const wide = i % 3 !== 1;
  const w = wide ? 1600 : 1200;
  const h = wide ? 1200 : 1600;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs>
<rect width="100%" height="100%" fill="url(#g)"/>
<g fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="10"><rect x="${w * 0.2}" y="${h * 0.18}" width="${w * 0.6}" height="${h * 0.64}"/><line x1="${w * 0.2}" y1="${h * 0.5}" x2="${w * 0.8}" y2="${h * 0.5}" stroke-width="18"/></g>
<circle cx="${w * 0.66}" cy="${h * 0.34}" r="${Math.min(w, h) * 0.08}" fill="#fff" fill-opacity=".9"/>
<text x="50%" y="${h * 0.12}" text-anchor="middle" font-family="sans-serif" font-size="${Math.round(w * 0.05)}" font-weight="700" fill="#fff">샘플 사진 · ${label}</text>
</svg>`;
  return { url: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`, width: w, height: h, label };
}

function generateSampleFeed(players, today = todayKST()) {
  const rand = mulberry32(20251214);
  const pick = (list) => list[Math.floor(rand() * list.length)];
  // 샘플 선수 계정 (선수 학생 계정은 5번 선수와 연결)
  const people = [
    ...DEMO_MEMBERS.map((m) => ({ id: m.id, display_name: m.display_name, player_id: m.role === 'member' ? players.find((p) => p.number === 5)?.id || null : null, role: m.role })),
    ...players
      .filter((p) => p.number !== 5)
      .slice(0, 8)
      .map((p, i) => ({ id: `sample-user-${i + 1}`, display_name: p.name, player_id: p.id, role: 'member' })),
  ];
  const students = people.filter((m) => m.player_id);
  const GOOD = ['리시브할 때 발이 먼저 나갔다', '서브 목적타가 6번 중 4번 들어갔다', '토스를 높게 올려서 공격수가 편했다', '콜을 크게 했다', '블로킹 손 모양이 좋아졌다'];
  const IMPROVE = ['토스가 네트에 너무 붙었다', '긴 서브에 뒤로 물러나는 게 늦었다', '스파이크 타이밍이 빨랐다', '디그 후 자리 복귀가 늦었다', '서브 토스가 흔들렸다'];
  const NEXT = ['다음엔 무릎을 더 낮추기', '서브 루틴 3번 지키기', '공격 들어가기 전에 세터 보기', '리시브 후 바로 다음 자리로', '토스 높이 일정하게'];
  const logs = [];
  const comments = [];
  for (let d = 0; d < 6; d += 1) {
    const date = addDays(today, -d * 2);
    const writers = students.slice(0).sort(() => rand() - 0.5).slice(0, 2 + Math.floor(rand() * 2));
    writers.forEach((w, k) => {
      const at = kstIso(date, 19, 10 + k * 7);
      const id = uuid();
      logs.push({
        id, author_id: w.id, practice_date: date,
        good: pick(GOOD), improve: pick(IMPROVE), next_goal: pick(NEXT),
        note: rand() < 0.3 ? '오늘은 다 같이 마지막까지 집중했다!' : null,
        edited_at: null, created_at: at, updated_at: at, deleted_at: null, deleted_by: null,
      });
      if (rand() < 0.6) {
        const c = kstIso(date, 20, 5 + k);
        comments.push({ id: uuid(), log_id: id, photo_id: null, author_id: 'demo-admin', body: pick(['좋아요! 다음 훈련에서 같이 확인해 봐요.', '발 먼저! 잘 기억했네요.', '목표 좋아요 👍']), edited_at: null, created_at: c, updated_at: c, deleted_at: null, deleted_by: null });
      }
    });
  }
  const albumAt = kstIso(addDays(today, -6), 18, 0);
  const albums = [
    { id: 'sample-album-1', title: '12월 친선경기', album_date: addDays(today, -6), created_by: 'demo-admin', created_at: albumAt, updated_at: albumAt, deleted_at: null, deleted_by: null },
    { id: 'sample-album-2', title: '겨울 훈련', album_date: null, created_by: 'sample-user-1', created_at: albumAt, updated_at: albumAt, deleted_at: null, deleted_by: null },
  ];
  const photos = [];
  const urls = {};
  for (let i = 0; i < 7; i += 1) {
    const art = samplePhotoSvg(i);
    const date = addDays(today, -[0, 0, 2, 6, 6, 9, 13][i]);
    const at = kstIso(date, 18, 30 + i);
    const path = `sample/${i + 1}.svg`;
    urls[path] = art.url;
    const tagged = players.slice(i, i + 2 + (i % 3)).map((p) => p.id);
    photos.push({
      id: `sample-photo-${i + 1}`, path, width: art.width, height: art.height, size_bytes: 240000, taken_date: date,
      album_id: i === 3 || i === 4 ? 'sample-album-1' : i === 5 ? 'sample-album-2' : null,
      caption: i % 2 ? `${art.label} (샘플)` : null, player_ids: tagged,
      starred: i < 4, starred_at: i < 4 ? at : null,
      uploaded_by: i % 2 ? 'demo-admin' : pick(students).id,
      created_at: at, updated_at: at, deleted_at: null, deleted_by: null,
    });
  }
  const likes = [];
  photos.forEach((ph) => {
    people.forEach((m) => { if (rand() < 0.35) likes.push({ photo_id: ph.id, user_id: m.id, created_at: ph.created_at }); });
  });
  const pc = kstIso(today, 19, 40);
  comments.push({ id: uuid(), log_id: null, photo_id: 'sample-photo-1', author_id: students[0]?.id || 'demo-member', body: '이 날 진짜 재밌었다 ㅎㅎ', edited_at: null, created_at: pc, updated_at: pc, deleted_at: null, deleted_by: null });
  return { logs, comments, albums, photos, likes, people, urls };
}

const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])$/;
const ROSTER_URL = new URL('../../../private/roster-2026.json', import.meta.url).href;

/** 이 컴퓨터에서 미리 볼 때만 실제 명단을 읽는다. 배포된 사이트에서는 읽지 않는다. */
async function loadLocalRoster() {
  if (!LOCAL_HOST.test(location.hostname)) return null;
  try {
    const res = await fetch(ROSTER_URL, { cache: 'no-store' });
    if (!res.ok) return null;
    const data = await res.json();
    const year = Number(data.schoolYear);
    if (!Array.isArray(data.players) || !year) return null;
    const now = new Date().toISOString();
    return data.players
      .filter((p) => p && typeof p.name === 'string' && p.name.trim())
      .map((p, i) => ({
        id: `roster-${String(i + 1).padStart(2, '0')}`,
        name: p.name.trim(),
        number: Number.isInteger(p.number) ? p.number : null,
        entry_year: p.grade ? year - Number(p.grade) + 1 : null,
        class_year: year,
        class_no: p.class_no ?? null,
        student_no: p.student_no ?? null,
        birth_date: p.birth_date ?? null,
        height_cm: p.height_cm ?? null,
        team_name: CONFIG.TEAM_NAME,
        debut_year: p.debut_year ?? null,
        specialty: p.specialty ?? null,
        position_main: p.position_main ?? null,
        position_sub: p.position_sub ?? null,
        photo_path: null,
        created_at: now,
        updated_at: now,
        deleted_at: null,
      }));
  } catch {
    return null;
  }
}

export function createDemoBackend() {
  const members = DEMO_MEMBERS.map((m) => ({ ...m }));
  const invites = [
    { code: 'SDVT2026', role: 'member', max_uses: 40, used_count: 0, expires_at: null, active: true, note: '선수 가입용 (미리보기)', created_at: '2026-03-02T08:00:00Z' },
    { code: 'REC7K2Q9', role: 'recorder', max_uses: 2, used_count: 0, expires_at: null, active: true, note: '기록 담당 (미리보기)', created_at: '2026-03-02T08:05:00Z' },
  ];
  let rosterPromise = null;
  const photoUrls = new Map(); // 미리보기에서 올린 사진·샘플 사진 주소 (새로고침하면 사라짐)
  let demoStaff = null; // 미리보기에서 고친 감독 락커
  let demoUsed = 0; // 미리보기에서 올린 영상 크기
  const roster = () => {
    if (!rosterPromise) rosterPromise = loadLocalRoster();
    return rosterPromise;
  };

  return {
    mode: 'demo',

    demoProfile(role) {
      const m = members.find((x) => x.role === role) || members[0];
      return { ...m };
    },

    /**
     * dataset: 'roster'(우리 팀 명단, 기록 없음) | 'sample'(샘플 기록)
     * 지정하지 않으면 명단 파일이 있으면 'roster', 없으면 'sample'
     */
    async loadAll({ dataset } = {}) {
      await wait(200);
      const players = await roster();
      const hasRoster = Boolean(players && players.length);
      const use = dataset === 'sample' || !hasRoster ? 'sample' : 'roster';
      if (use === 'roster') {
        return { dataset: 'roster', hasRoster, players: players.map((p) => ({ ...p })), attendance: [], serves: [], matches: [], plays: [] };
      }
      return { dataset: 'sample', hasRoster, matches: [], plays: [], ...generateSampleData() };
    },

    /** 피드백존·포토존: 샘플 기록이면 샘플 일지·사진, 우리 팀 명단이면 빈 목록 */
    async fetchFeed({ dataset } = {}) {
      await wait(120);
      const base = DEMO_MEMBERS.map((m) => ({ id: m.id, display_name: m.display_name, player_id: null, role: m.role }));
      if (dataset !== 'sample') return { ready: true, logs: [], comments: [], albums: [], photos: [], likes: [], people: base };
      const { players } = generateSampleData();
      const feed = generateSampleFeed(players);
      Object.entries(feed.urls).forEach(([k, v]) => photoUrls.set(k, v));
      return { ready: true, ...feed };
    },

    /** 감독 락커·영상: 샘플 기록이면 샘플 감독 락커, 영상은 미리보기에서 올린 것만 (새로고침하면 사라짐) */
    async fetchMedia({ dataset } = {}) {
      await wait(100);
      if (dataset !== 'sample') return { ready: true, staff: demoStaff ? [{ ...demoStaff }] : [], videos: [], videoNotes: [] };
      const staff = demoStaff || {
        id: 'sample-coach',
        role: 'head_coach',
        name: '이도윤',
        message: '끝까지 공을 보는 팀이 이긴다.',
        photo_path: null,
        created_at: '2026-03-02T08:00:00Z',
        updated_at: '2026-03-02T08:00:00Z',
        deleted_at: null,
      };
      return { ready: true, staff: [{ ...staff }], videos: [], videoNotes: [] };
    },

    async saveStaff(row) {
      await wait(200);
      const at = new Date().toISOString();
      demoStaff = { role: 'head_coach', photo_path: null, created_at: at, deleted_at: null, ...(demoStaff || {}), ...row, id: row.id || demoStaff?.id || `local-${uuid().slice(0, 8)}`, updated_at: at };
      return { ...demoStaff };
    },

    async uploadStaffPhoto(staffId, blob) {
      await wait(200);
      const path = `staff/${staffId}/${Date.now()}.jpg`;
      photoUrls.set(path, URL.createObjectURL(blob));
      return path;
    },

    async uploadTeamVideo(userId, videoId, video, poster) {
      await wait(400);
      const path = `${userId}/${videoId}.mp4`;
      photoUrls.set(path, URL.createObjectURL(video));
      let posterPath = null;
      if (poster) {
        posterPath = `${userId}/${videoId}.jpg`;
        photoUrls.set(posterPath, URL.createObjectURL(poster));
      }
      demoUsed += video.size + (poster?.size || 0);
      return { path, poster_path: posterPath };
    },

    async teamVideoUrls(paths) {
      const out = {};
      for (const p of paths) if (photoUrls.has(p)) out[p] = photoUrls.get(p);
      return out;
    },

    async removeVideoFiles(paths) {
      await wait(200);
      for (const p of paths) {
        if (!p || !photoUrls.has(p)) continue;
        URL.revokeObjectURL(photoUrls.get(p));
        photoUrls.delete(p);
      }
    },

    async storageUsed() {
      return 312 * 1024 * 1024 + demoUsed; // 미리보기: 사진이 이미 312MB 있다고 치고
    },

    async uploadTeamPhoto(userId, photoId, blob) {
      await wait(250);
      const path = `${userId}/${photoId}.jpg`;
      photoUrls.set(path, URL.createObjectURL(blob));
      return path;
    },

    async teamPhotoUrls(paths) {
      const out = {};
      for (const p of paths) if (photoUrls.has(p)) out[p] = photoUrls.get(p);
      return out;
    },

    /** 저장 흉내: 잠깐 기다렸다가 성공 (아무 데도 저장하지 않음) */
    async exec() {
      await wait(280 + Math.random() * 320);
    },

    subscribe() {
      return () => {};
    },

    async savePlayer(player) {
      await wait(300);
      const now = new Date().toISOString();
      return { ...player, id: player.id || `local-${uuid().slice(0, 8)}`, created_at: player.created_at || now, updated_at: now };
    },

    async uploadPlayerPhoto() {
      throw Object.assign(new Error('미리보기 모드에서는 사진을 올릴 수 없어요. Supabase를 연결하면 올릴 수 있어요.'), { user: true });
    },

    async photoUrl(path) {
      return (path && photoUrls.get(path)) || null;
    },

    admin: {
      async listMembers() {
        await wait(200);
        return members.map((m) => ({ ...m }));
      },
      async setRole(userId, role) {
        await wait(200);
        const m = members.find((x) => x.id === userId);
        if (m) m.role = role;
      },
      async setActive(userId, active) {
        await wait(200);
        const m = members.find((x) => x.id === userId);
        if (m) m.active = active;
      },
      async linkPlayer(userId, playerId) {
        await wait(200);
        const m = members.find((x) => x.id === userId);
        if (m) m.player_id = playerId;
      },
      async listInvites() {
        await wait(200);
        return invites.map((i) => ({ ...i }));
      },
      async createInvite(invite) {
        await wait(250);
        if (invites.some((i) => i.code === invite.code)) {
          throw Object.assign(new Error('이미 있는 코드예요. 다른 코드를 만들어 주세요.'), { user: true });
        }
        const row = { used_count: 0, active: true, created_at: new Date().toISOString(), ...invite };
        invites.unshift(row);
        return { ...row };
      },
      async setInviteActive(code, active) {
        await wait(200);
        const i = invites.find((x) => x.code === code);
        if (i) i.active = active;
      },
    },
  };
}
