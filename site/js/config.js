// SDVT 설정
// Supabase 주소와 공개 키(anon key)를 넣으면 실제 저장 모드로 동작한다.
// 두 값이 비어 있으면 "샘플 모드"(가짜 데이터, 저장 안 됨)로 열린다.
// anon key는 공개되어도 되는 값이다. service_role 키나 DB 비밀번호는 절대 여기에 넣지 않는다.
export const CONFIG = {
  SUPABASE_URL: 'https://ybpwhbnolohlcvnzbwvm.supabase.co',
  // Publishable key (예전 이름: anon public key). 공개돼도 괜찮은 값이다.
  SUPABASE_ANON_KEY: 'sb_publishable_0DqiVYLAarbNH096K3JXuA_sKRGe7_y',

  // 학생은 이메일 없이 아이디로 가입한다. 내부적으로만 "아이디@이 주소" 형태의 계정 이름을 쓴다.
  AUTH_EMAIL_DOMAIN: 'sdvt.example.com',

  TIMEZONE: 'Asia/Seoul',
  // 학년이 바뀌는 날 (학년도 기준 3월 1일)
  GRADE_ROLLOVER: { month: 3, day: 1 },

  TEAM_NAME: '성덕중학교 배구부',
  TEAM_NAME_EN: 'SEONGDEOK VOLLEYBALL TEAM',
  SINCE: 2025,

  // 다음 대회. 날짜가 정해지면 { name: '스포츠클럽대회', date: '2027-05-20' } 처럼 넣는다.
  TOURNAMENT: null,
};

// 포지션 명칭 (supabase/migrations/0001_init.sql 의 position_name 과 같아야 한다)
export const POSITIONS = ['세터', '센터', '레프트', '라이트', '앞차', '백차', 'A', '레프트백', '센터백', '라이트백'];

export const ROLE_LABEL = {
  admin: '감독님',
  recorder: '기록 담당',
  member: '선수',
};

// 이 컴퓨터에서 미리 볼 때 주소에 ?demo 를 붙이면 실제 서버 대신 샘플 모드로 연다 (아무 데도 저장 안 됨).
// 예: http://127.0.0.1:5180/site/?demo#/match   배포된 사이트에서는 동작하지 않는다.
const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
export const FORCE_DEMO = LOCAL_HOST && new URLSearchParams(location.search).has('demo');

export const isLiveConfigured = () => !FORCE_DEMO && Boolean(CONFIG.SUPABASE_URL && CONFIG.SUPABASE_ANON_KEY);
