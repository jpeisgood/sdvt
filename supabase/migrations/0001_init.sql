-- =====================================================================
-- SDVT (SEONGDEOK VOLLEYBALL TEAM) 데이터베이스 1단계
--   계정(초대코드) · 락커룸(선수) · 출석 · 서브 기록
--
-- 데이터 안전 원칙 (예전 Firebase 사이트에서 기록이 사라진 원인을 막기 위함)
--   1. 기록은 한 줄씩 "추가만" 한다. 목록을 통째로 덮어쓰는 저장은 구조적으로 불가능.
--   2. 서브 기록은 수정할 수 없다. 지우기도 "삭제 표시(deleted_at)"만 가능하고 복구된다.
--   3. 누가 무엇을 할 수 있는지는 화면이 아니라 데이터베이스(RLS)가 강제한다.
--   4. 선수·출석·권한이 바뀌면 바뀌기 전 내용이 audit_log에 자동으로 남는다.
--   5. 로그인한 팀원만 읽을 수 있다. 주소와 공개 키만으로는 아무것도 볼 수 없다.
--
-- 실행 방법: Supabase 대시보드 > SQL Editor 에 이 파일 전체를 붙여넣고 Run.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 0. 공통 타입
-- ---------------------------------------------------------------------
create type public.member_role as enum ('admin', 'recorder', 'member');

-- 포지션 명칭은 여기 한 곳에서만 정한다 (화면의 js/config.js 와 같아야 함)
create domain public.position_name as text
  check (value in ('세터','센터','레프트','라이트','앞차','백차','A','레프트백','센터백','라이트백'));

-- ---------------------------------------------------------------------
-- 1. 선수 (락커룸)
-- ---------------------------------------------------------------------
create table public.players (
  id            uuid primary key default gen_random_uuid(),
  name          text not null check (char_length(btrim(name)) between 1 and 20),
  number        smallint check (number between 0 and 99),
  entry_year    smallint check (entry_year between 2015 and 2100),   -- 입학년도 → 학년은 화면에서 자동 계산
  class_year    smallint check (class_year between 2015 and 2100),   -- 아래 반·번호가 맞는 학년도 (해마다 바뀜)
  class_no      smallint check (class_no between 1 and 30),          -- 반
  student_no    smallint check (student_no between 1 and 60),        -- 번호
  birth_date    date,
  height_cm     smallint check (height_cm between 100 and 230),
  team_name     text not null default '성덕중학교 배구부' check (char_length(team_name) <= 40),
  debut_year    smallint check (debut_year between 2015 and 2100),
  specialty     text check (char_length(specialty) <= 60),
  position_main public.position_name,
  position_sub  public.position_name,
  photo_path    text,                                                -- storage: player-photos 버킷 안의 경로
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz                                          -- 락커에서 내리기(복구 가능)
);
comment on table public.players is '선수 프로필. 몸무게 항목은 두지 않는다.';

-- ---------------------------------------------------------------------
-- 2. 팀원 계정 (Supabase auth.users 와 1:1)
-- ---------------------------------------------------------------------
create table public.profiles (
  id            uuid primary key references auth.users(id) on delete cascade,
  username      text not null unique check (username ~ '^[a-z0-9_]{3,20}$'),
  display_name  text not null check (char_length(btrim(display_name)) between 1 and 20),
  avatar_path   text,
  role          public.member_role not null default 'member',
  player_id     uuid references public.players(id),
  active        boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 3. 초대코드
-- ---------------------------------------------------------------------
create table public.invite_codes (
  code          text primary key check (code ~ '^[A-Z0-9]{6,16}$'),
  role          public.member_role not null default 'member',
  max_uses      int not null default 40 check (max_uses between 1 and 500),
  used_count    int not null default 0 check (used_count >= 0),
  expires_at    timestamptz,
  active        boolean not null default true,
  note          text check (char_length(note) <= 60),
  created_by    uuid references auth.users(id),
  created_at    timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 4. 출석 (선수 1명 × 날짜 1칸. 목록 통째 저장이 아님)
-- ---------------------------------------------------------------------
create table public.attendance (
  practice_date date not null,
  player_id     uuid not null references public.players(id),
  present       boolean not null,
  recorded_by   uuid not null default auth.uid() references auth.users(id),
  updated_at    timestamptz not null default now(),
  primary key (practice_date, player_id)
);

-- ---------------------------------------------------------------------
-- 5. 서브 기록 (추가 전용)
--   좌표계: 상대 코트를 서버 쪽에서 바라본 모습, 단위 미터
--     x: 0 = 왼쪽 사이드라인, 9 = 오른쪽 사이드라인
--     y: 0 = 상대 엔드라인(깊은 쪽), 9 = 네트
--   9칸 번호(도어락 배열): 1 2 3 / 4 5 6 / 7 8 9  (1 = 왼쪽 위 = 깊은 왼쪽)
--   라인 위에 떨어진 공은 인(in).
-- ---------------------------------------------------------------------
create table public.serve_events (
  id            uuid primary key,              -- 기록한 기기가 만든 id: 같은 기록을 여러 번 보내도 한 번만 저장됨
  player_id     uuid not null references public.players(id),
  practice_date date not null,
  occurred_at   timestamptz not null,
  context       text not null default 'practice' check (context in ('practice','match')),
  match_id      uuid,                          -- 3단계(친선경기)에서 연결
  target_zone   smallint check (target_zone between 1 and 9),
  result        text not null check (result in ('in','out','net')),
  land_x        real check (land_x between -6 and 15),
  land_y        real check (land_y between -6 and 12),
  land_zone     smallint generated always as (
                  case when result = 'in'
                       then (least(2, floor(land_y / 3)::int) * 3 + least(2, floor(land_x / 3)::int) + 1)::smallint
                  end) stored,
  on_target     boolean generated always as (
                  result = 'in' and target_zone is not null and
                  target_zone = (least(2, floor(land_y / 3)::int) * 3 + least(2, floor(land_x / 3)::int) + 1)
                ) stored,
  recorded_by   uuid not null default auth.uid() references auth.users(id),
  created_at    timestamptz not null default now(),
  deleted_at    timestamptz,
  deleted_by    uuid references auth.users(id),
  updated_at    timestamptz not null default now(), -- 삭제 표시/복구 때 서버가 자동으로 바꿈 (기기끼리 맞출 때 사용)
  constraint serve_landing_consistent check (
       (result = 'net' and land_x is null and land_y is null)
    or (result = 'in'  and land_x between 0 and 9 and land_y between 0 and 9)
    or (result = 'out' and land_x is not null and land_y is not null
                       and not (land_x between 0 and 9 and land_y between 0 and 9))
  ),
  constraint serve_deleted_pair check ((deleted_at is null) = (deleted_by is null))
);
comment on column public.serve_events.on_target is '목적타 적중: 목표 구역에 들어감. 목적타 성공률 = 적중 ÷ 전체 서브';

create index serve_events_date_idx   on public.serve_events (practice_date) where deleted_at is null;
create index serve_events_player_idx on public.serve_events (player_id, practice_date) where deleted_at is null;
create index serve_events_created_idx on public.serve_events (created_at, id);
create index serve_events_updated_idx on public.serve_events (updated_at, id);
create index attendance_player_idx   on public.attendance (player_id, practice_date);

-- ---------------------------------------------------------------------
-- 6. 변경 이력 (실수로 바꾼 내용도 되돌릴 수 있게)
-- ---------------------------------------------------------------------
create table public.audit_log (
  id          bigint generated always as identity primary key,
  table_name  text not null,
  row_key     text not null,
  action      text not null,
  old_data    jsonb,
  new_data    jsonb,
  actor       uuid default auth.uid(),
  at          timestamptz not null default now()
);

-- =====================================================================
-- 함수
-- =====================================================================

-- 권한 확인 (RLS 정책 안에서 사용)
create or replace function public.my_role() returns public.member_role
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = (select auth.uid()) and active
$$;

create or replace function public.is_member() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and active)
$$;

create or replace function public.is_recorder() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.my_role() in ('admin','recorder'), false)
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.my_role() = 'admin', false)
$$;

-- updated_at 자동 갱신
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger players_touch    before update on public.players    for each row execute function public.touch_updated_at();
create trigger profiles_touch   before update on public.profiles   for each row execute function public.touch_updated_at();
create trigger attendance_touch before update on public.attendance for each row execute function public.touch_updated_at();
-- 서브 기록은 updated_at 권한이 없어도 트리거가 바꿔 준다 (삭제 표시/복구 시각)
create trigger serve_events_touch before update on public.serve_events for each row execute function public.touch_updated_at();

-- 변경 이력 남기기
create or replace function public.audit_row() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_key text;
begin
  if tg_table_name = 'attendance' then
    v_key := coalesce(new.practice_date, old.practice_date)::text || ':' || coalesce(new.player_id, old.player_id)::text;
  elsif tg_table_name = 'invite_codes' then
    v_key := coalesce(new.code, old.code);
  else
    v_key := coalesce(new.id, old.id)::text;
  end if;
  insert into public.audit_log (table_name, row_key, action, old_data, new_data)
  values (tg_table_name, v_key, lower(tg_op),
          case when tg_op <> 'INSERT' then to_jsonb(old) end,
          case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return coalesce(new, old);
end $$;

create trigger players_audit      after insert or update or delete on public.players      for each row execute function public.audit_row();
create trigger profiles_audit     after update or delete           on public.profiles     for each row execute function public.audit_row();
create trigger attendance_audit   after insert or update or delete on public.attendance   for each row execute function public.audit_row();
create trigger invite_codes_audit after insert or update or delete on public.invite_codes for each row execute function public.audit_row();
create trigger serve_events_audit after update or delete           on public.serve_events for each row execute function public.audit_row();

-- 서브 기록은 삭제 표시/복구 외에는 바뀌지 않게 한 번 더 막는다
create or replace function public.serve_events_guard() returns trigger
language plpgsql as $$
begin
  if (new.id, new.player_id, new.practice_date, new.occurred_at, new.context, new.match_id,
      new.target_zone, new.result, new.land_x, new.land_y, new.recorded_by, new.created_at)
     is distinct from
     (old.id, old.player_id, old.practice_date, old.occurred_at, old.context, old.match_id,
      old.target_zone, old.result, old.land_x, old.land_y, old.recorded_by, old.created_at) then
    raise exception 'SERVE_EVENTS_ARE_APPEND_ONLY';
  end if;
  return new;
end $$;
create trigger serve_events_guard before update on public.serve_events for each row execute function public.serve_events_guard();

-- 초대코드 확인 (가입 화면에서 미리 확인용. 맞다/틀리다만 알려줌)
create or replace function public.check_invite(p_code text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.invite_codes
     where code = upper(btrim(p_code)) and active
       and (expires_at is null or expires_at > now())
       and used_count < max_uses)
$$;

-- 아이디 사용 가능 여부
create or replace function public.username_available(p_username text) returns boolean
language sql stable security definer set search_path = public as $$
  select not exists (select 1 from public.profiles where username = lower(btrim(p_username)))
$$;

-- 가입: 초대코드가 맞아야만 계정이 만들어진다 (틀리면 가입 자체가 취소됨)
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_code     text := upper(btrim(coalesce(new.raw_user_meta_data->>'invite_code', '')));
  v_name     text := btrim(coalesce(new.raw_user_meta_data->>'display_name', ''));
  v_username text := lower(btrim(coalesce(new.raw_user_meta_data->>'username', '')));
  v_invite   public.invite_codes%rowtype;
begin
  select * into v_invite
    from public.invite_codes
   where code = v_code and active
     and (expires_at is null or expires_at > now())
     and used_count < max_uses
   for update;
  if not found then
    raise exception 'INVALID_INVITE_CODE';
  end if;

  insert into public.profiles (id, username, display_name, role)
  values (new.id, v_username, v_name, v_invite.role);

  update public.invite_codes set used_count = used_count + 1 where code = v_invite.code;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 관리자: 팀원 역할 바꾸기 (기록 담당 지정 등)
create or replace function public.set_member_role(p_user uuid, p_role public.member_role) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'ADMIN_ONLY'; end if;
  if p_user = auth.uid() and p_role <> 'admin' then raise exception 'CANNOT_DEMOTE_SELF'; end if;
  update public.profiles set role = p_role where id = p_user;
end $$;

-- 관리자: 팀원 비활성/활성 (탈퇴 처리. 기록은 그대로 남음)
create or replace function public.set_member_active(p_user uuid, p_active boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'ADMIN_ONLY'; end if;
  if p_user = auth.uid() then raise exception 'CANNOT_DEACTIVATE_SELF'; end if;
  update public.profiles set active = p_active where id = p_user;
end $$;

-- 관리자: 팀원 계정과 선수 연결
create or replace function public.link_member_player(p_user uuid, p_player uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'ADMIN_ONLY'; end if;
  update public.profiles set player_id = p_player where id = p_user;
end $$;

-- =====================================================================
-- 권한 (RLS + 컬럼 권한)
--   anon(로그인 안 함)은 테이블에 아무 권한이 없다.
--   삭제(DELETE) 권한은 누구에게도 주지 않는다.
-- =====================================================================
alter table public.players      enable row level security;
alter table public.profiles     enable row level security;
alter table public.invite_codes enable row level security;
alter table public.attendance   enable row level security;
alter table public.serve_events enable row level security;
alter table public.audit_log    enable row level security;

revoke all on public.players, public.profiles, public.invite_codes,
              public.attendance, public.serve_events, public.audit_log from anon, authenticated;

-- 선수: 팀원 읽기 / 관리자만 등록·수정
grant select, insert, update on public.players to authenticated;
create policy players_read   on public.players for select to authenticated using (public.is_member());
create policy players_insert on public.players for insert to authenticated with check (public.is_admin());
create policy players_update on public.players for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- 계정: 팀원끼리 이름·사진은 보임 / 본인은 이름·사진만 수정 / 역할은 관리자 함수로만
grant select on public.profiles to authenticated;
grant update (display_name, avatar_path) on public.profiles to authenticated;
create policy profiles_read on public.profiles for select to authenticated using (public.is_member() or id = (select auth.uid()));
create policy profiles_update_self on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- 초대코드: 관리자만
grant select, insert, update on public.invite_codes to authenticated;
create policy invites_admin_read   on public.invite_codes for select to authenticated using (public.is_admin());
create policy invites_admin_insert on public.invite_codes for insert to authenticated with check (public.is_admin());
create policy invites_admin_update on public.invite_codes for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- 출석: 팀원 읽기 / 관리자·기록 담당 쓰기
grant select, insert, update on public.attendance to authenticated;
create policy attendance_read   on public.attendance for select to authenticated using (public.is_member());
create policy attendance_insert on public.attendance for insert to authenticated
  with check (public.is_recorder() and recorded_by = (select auth.uid()));
create policy attendance_update on public.attendance for update to authenticated
  using (public.is_recorder()) with check (public.is_recorder() and recorded_by = (select auth.uid()));

-- 서브 기록: 팀원 읽기 / 관리자·기록 담당 추가 / 삭제 표시·복구만 가능
grant select, insert on public.serve_events to authenticated;
grant update (deleted_at, deleted_by) on public.serve_events to authenticated;
create policy serves_read   on public.serve_events for select to authenticated using (public.is_member());
create policy serves_insert on public.serve_events for insert to authenticated
  with check (public.is_recorder() and recorded_by = (select auth.uid()) and deleted_at is null);
create policy serves_soft_delete on public.serve_events for update to authenticated
  using (public.is_recorder())
  with check (public.is_recorder() and (deleted_by is null or deleted_by = (select auth.uid())));

-- 변경 이력: 관리자만 읽기
grant select on public.audit_log to authenticated;
create policy audit_admin_read on public.audit_log for select to authenticated using (public.is_admin());

-- 함수 실행 권한
revoke execute on function public.check_invite(text), public.username_available(text) from public;
grant  execute on function public.check_invite(text), public.username_available(text) to anon, authenticated;
revoke execute on function public.set_member_role(uuid, public.member_role),
                           public.set_member_active(uuid, boolean),
                           public.link_member_player(uuid, uuid) from public, anon;
grant  execute on function public.set_member_role(uuid, public.member_role),
                           public.set_member_active(uuid, boolean),
                           public.link_member_player(uuid, uuid) to authenticated;

-- =====================================================================
-- 실시간 반영 (다른 기기에서 기록하면 바로 보이게)
-- =====================================================================
alter publication supabase_realtime add table public.players, public.attendance, public.serve_events;

-- =====================================================================
-- 선수 사진 저장소 (비공개: 로그인한 팀원만 볼 수 있음)
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('player-photos', 'player-photos', false, 2097152, array['image/jpeg','image/webp','image/png'])
on conflict (id) do nothing;

create policy player_photos_read on storage.objects for select to authenticated
  using (bucket_id = 'player-photos' and public.is_member());
create policy player_photos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'player-photos' and public.is_admin());
create policy player_photos_update on storage.objects for update to authenticated
  using (bucket_id = 'player-photos' and public.is_admin())
  with check (bucket_id = 'player-photos' and public.is_admin());
