-- =====================================================================
-- SDVT 2·3단계: 친선경기와 플레이 기록 (전력분석관 키보드 코드 기록)
--   0001_init.sql 다음에 한 번만 실행한다.
--   새 표 두 개만 만든다. 이미 있는 선수, 출석, 서브 기록은 건드리지 않는다.
--   중간에 하나라도 실패하면 전부 취소된다(begin ~ commit).
--
--   기록 코드 예: 7S#3  = 7번 서브 득점, 3번 구역
--                 a12A# = 상대 12번 공격 득점
--                 p / ap = 우리 득점 / 상대 득점 (원인을 적지 않을 때)
--   기술: S 서브, R 리시브, E 토스, A 공격, B 블로킹, D 디그, F 프리볼
--   평가: # 최고(득점), + 좋음, ! 보통, - 나쁨, / 넘어감·막힘, = 실패(실점)
-- =====================================================================
begin;

-- ---------------------------------------------------------------------
-- 1. 친선경기
-- ---------------------------------------------------------------------
create table public.matches (
  id               uuid primary key,              -- 기록한 기기가 만든 id
  match_date       date not null,
  opponent         text not null check (char_length(btrim(opponent)) between 1 and 40),
  venue            text check (venue is null or char_length(venue) <= 40),
  best_of          smallint not null default 3 check (best_of in (1, 3, 5)),
  set_points       smallint not null default 21 check (set_points between 5 and 30),
  final_set_points smallint not null default 21 check (final_set_points between 5 and 30),
  note             text check (note is null or char_length(note) <= 300),
  finished_at      timestamptz,
  created_by       uuid not null default auth.uid() references auth.users(id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  deleted_at       timestamptz,
  deleted_by       uuid references auth.users(id),
  constraint match_deleted_pair check ((deleted_at is null) = (deleted_by is null))
);

-- ---------------------------------------------------------------------
-- 2. 플레이 기록 (한 줄 = 코드 하나)
--   kind = touch     : 선수 한 명의 기술 하나 (서브, 리시브, 토스, 공격, 블로킹, 디그, 프리볼)
--          point     : 원인을 적지 않은 득점 (p = 우리, ap = 상대)
--          set_start : 세트 시작 (첫 서브 팀과 서브 순서)
--   점수는 저장하지 않는다. 기록을 순서대로 다시 계산해서 보여 준다.
-- ---------------------------------------------------------------------
create table public.play_events (
  id            uuid primary key,                -- 기록한 기기가 만든 id: 여러 번 보내도 한 번만 저장됨
  context       text not null check (context in ('practice','match')),
  match_id      uuid references public.matches(id),
  set_no        smallint check (set_no between 1 and 5),
  practice_date date not null,
  occurred_at   timestamptz not null,
  kind          text not null check (kind in ('touch','point','set_start','lineup')),
  team          text not null check (team in ('us','them')),
  player_id     uuid references public.players(id),
  jersey        smallint check (jersey between 0 and 99),
  skill         text check (skill in ('S','R','E','A','B','D','F')),
  skill_type    text check (skill_type in ('T')),            -- T = 팁(공격에만)
  effect        text check (effect in ('#','+','!','-','/','=')),
  zone          smallint check (zone between 1 and 9),        -- 공이 떨어진 구역(도어락 번호, 서브·공격에만)
  serve_order   smallint[] check (serve_order is null or cardinality(serve_order) <= 12),
  -- 코트 배치 9자리 등번호 (빈자리는 null). 순서: 센터, 세터, 레프트, 앞차, 백차, 라이트, 레프트백, 센터백, 라이트백
  lineup        smallint[] check (lineup is null or (cardinality(lineup) = 9 and 0 <= all(lineup) and 99 >= all(lineup))),
  lineup_reason text check (lineup_reason in ('start','change','sub')),   -- 처음 배치 / 재배치 / 교체
  code          text not null check (char_length(code) between 1 and 40),
  recorded_by   uuid not null default auth.uid() references auth.users(id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz,
  deleted_by    uuid references auth.users(id),
  constraint play_context check (
       (context = 'match'    and match_id is not null and set_no is not null)
    or (context = 'practice' and match_id is null and set_no is null and kind in ('touch','lineup') and team = 'us')
  ),
  constraint play_shape check (
       (kind = 'touch'     and skill is not null and effect is not null)
    or (kind = 'point'     and skill is null and effect is null and skill_type is null and zone is null
                           and player_id is null and jersey is null)
    or (kind = 'set_start' and skill is null and effect is null and skill_type is null and zone is null
                           and player_id is null and jersey is null)
    or (kind = 'lineup'    and skill is null and effect is null and skill_type is null and zone is null
                           and player_id is null and jersey is null and team = 'us')
  ),
  constraint play_lineup        check ((kind in ('set_start','lineup')) = (lineup is not null)),
  constraint play_lineup_reason check ((kind = 'lineup') = (lineup_reason is not null)),
  constraint play_tip_attack   check (skill_type is null or skill = 'A'),
  constraint play_zone_skill   check (zone is null or skill in ('S','A')),
  constraint play_serve_order  check (serve_order is null or kind = 'set_start'),
  constraint play_player_is_us check (player_id is null or team = 'us'),
  constraint play_deleted_pair check ((deleted_at is null) = (deleted_by is null))
);
comment on table public.play_events is '키보드 코드 기록. 지우기는 삭제 표시만 하고 줄은 남긴다.';

create index matches_date_idx       on public.matches (match_date);
create index matches_updated_idx    on public.matches (updated_at, id);
create index play_events_match_idx  on public.play_events (match_id, occurred_at) where deleted_at is null;
create index play_events_date_idx   on public.play_events (practice_date) where deleted_at is null;
create index play_events_player_idx on public.play_events (player_id, practice_date) where deleted_at is null;
create index play_events_created_idx on public.play_events (created_at, id);
create index play_events_updated_idx on public.play_events (updated_at, id);

-- ---------------------------------------------------------------------
-- 3. 자동 시각, 변경 이력, 덮어쓰기 막기
-- ---------------------------------------------------------------------
create trigger matches_touch     before update on public.matches     for each row execute function public.touch_updated_at();
create trigger play_events_touch before update on public.play_events for each row execute function public.touch_updated_at();

create trigger matches_audit     after insert or update or delete on public.matches     for each row execute function public.audit_row();
create trigger play_events_audit after update or delete           on public.play_events for each row execute function public.audit_row();

-- 플레이 기록은 삭제 표시/복구 외에는 바뀌지 않게 한 번 더 막는다
create or replace function public.play_events_guard() returns trigger
language plpgsql as $$
begin
  if (new.id, new.context, new.match_id, new.set_no, new.practice_date, new.occurred_at, new.kind, new.team,
      new.player_id, new.jersey, new.skill, new.skill_type, new.effect, new.zone, new.serve_order, new.lineup, new.lineup_reason, new.code,
      new.recorded_by, new.created_at)
     is distinct from
     (old.id, old.context, old.match_id, old.set_no, old.practice_date, old.occurred_at, old.kind, old.team,
      old.player_id, old.jersey, old.skill, old.skill_type, old.effect, old.zone, old.serve_order, old.lineup, old.lineup_reason, old.code,
      old.recorded_by, old.created_at) then
    raise exception 'PLAY_EVENTS_ARE_APPEND_ONLY';
  end if;
  return new;
end $$;
create trigger play_events_guard before update on public.play_events for each row execute function public.play_events_guard();

-- 경기 정보는 만든 사람과 만든 시각을 바꿀 수 없다
create or replace function public.matches_guard() returns trigger
language plpgsql as $$
begin
  if (new.id, new.created_by, new.created_at) is distinct from (old.id, old.created_by, old.created_at) then
    raise exception 'MATCH_IDENTITY_IS_FIXED';
  end if;
  return new;
end $$;
create trigger matches_guard before update on public.matches for each row execute function public.matches_guard();

-- ---------------------------------------------------------------------
-- 4. 권한 (RLS + 컬럼 권한). 삭제(DELETE) 권한은 누구에게도 주지 않는다.
-- ---------------------------------------------------------------------
alter table public.matches     enable row level security;
alter table public.play_events enable row level security;
revoke all on public.matches, public.play_events from anon, authenticated;

-- 경기: 팀원 읽기 / 관리자·기록 담당 만들기와 고치기(정보, 끝 표시, 삭제 표시)
grant select, insert on public.matches to authenticated;
grant update (match_date, opponent, venue, best_of, set_points, final_set_points, note, finished_at, deleted_at, deleted_by)
  on public.matches to authenticated;
create policy matches_read   on public.matches for select to authenticated using (public.is_member());
create policy matches_insert on public.matches for insert to authenticated
  with check (public.is_recorder() and created_by = (select auth.uid()) and deleted_at is null);
create policy matches_update on public.matches for update to authenticated
  using (public.is_recorder())
  with check (public.is_recorder() and (deleted_by is null or deleted_by = (select auth.uid())));

-- 플레이: 팀원 읽기 / 관리자·기록 담당 추가 / 삭제 표시·복구만 가능
grant select, insert on public.play_events to authenticated;
grant update (deleted_at, deleted_by) on public.play_events to authenticated;
create policy plays_read   on public.play_events for select to authenticated using (public.is_member());
create policy plays_insert on public.play_events for insert to authenticated
  with check (public.is_recorder() and recorded_by = (select auth.uid()) and deleted_at is null);
create policy plays_soft_delete on public.play_events for update to authenticated
  using (public.is_recorder())
  with check (public.is_recorder() and (deleted_by is null or deleted_by = (select auth.uid())));

-- ---------------------------------------------------------------------
-- 5. 실시간 반영 (분석관 노트북에서 기록하면 다른 기기 점수판에 바로 보이게)
-- ---------------------------------------------------------------------
alter publication supabase_realtime add table public.matches, public.play_events;

commit;

-- 확인: 두 표가 만들어졌는지 (처음에는 둘 다 0줄)
select 'matches' as 표, count(*) as 줄 from public.matches
union all
select 'play_events', count(*) from public.play_events;
