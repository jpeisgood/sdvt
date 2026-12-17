-- =====================================================================
-- SDVT 10단계: 감독 락커와 영상 분석
--   0003_feedback_photos.sql 다음에 한 번만 실행한다.
--   새 표 3개(staff, videos, video_notes)와 영상 저장소(team-videos)만 만든다.
--   이미 있는 기록은 건드리지 않는다. 중간에 하나라도 실패하면 전부 취소된다(begin ~ commit).
--
--   지키는 원칙
--   - 영상과 시간 피드백은 지워도 "삭제 표시"만 한다. 실제 줄은 남는다.
--   - 영상 파일은 로그인한 팀원만 볼 수 있다(비공개 저장소, 한 파일 50MB까지).
--   - 영상은 감독님과 기록 담당만 올린다. 시간 피드백은 팀원 모두 남긴다.
--   - 무료 저장 공간(1GB)이 모자랄 때를 위해, 감독님만 "이미 삭제 표시한 영상"의
--     파일을 완전히 지울 수 있다. 영상 정보 줄과 피드백은 그대로 남는다.
-- =====================================================================
begin;

-- ---------------------------------------------------------------------
-- 1. 감독 락커 (사진, 이름, 한마디)
-- ---------------------------------------------------------------------
create table public.staff (
  id          uuid primary key default gen_random_uuid(),
  role        text not null default 'head_coach' check (role in ('head_coach')),
  name        text not null check (char_length(btrim(name)) between 1 and 20),
  message     text check (message is null or char_length(message) <= 40),  -- 감독님 한마디
  photo_path  text,                                                        -- player-photos 저장소: staff/<id>/<시각>.jpg
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz
);
create unique index staff_one_head_coach on public.staff (role) where deleted_at is null;

-- ---------------------------------------------------------------------
-- 2. 영상 (직접 올린 짧은 영상 또는 유튜브 링크)
-- ---------------------------------------------------------------------
create table public.videos (
  id              uuid primary key,                -- 올린 기기가 만든 id (다시 보내도 한 번만 저장)
  kind            text not null check (kind in ('file', 'youtube')),
  title           text not null check (char_length(btrim(title)) between 1 and 60),
  video_date      date not null,                   -- 찍은 날 (목록은 이 날짜순)
  memo            text check (memo is null or char_length(memo) <= 300),
  player_ids      uuid[] not null default '{}' check (cardinality(player_ids) <= 30), -- 영상에 나온 선수
  path            text unique,                     -- team-videos 저장소: <올린 사람 id>/<영상 id>.mp4
  poster_path     text unique,                     -- team-videos 저장소: <올린 사람 id>/<영상 id>.jpg (목록 그림)
  youtube_id      text check (youtube_id is null or youtube_id ~ '^[A-Za-z0-9_-]{11}$'),
  duration_sec    numeric(8,2) check (duration_sec is null or duration_sec between 0 and 43200),
  fps             numeric(6,2) check (fps is null or fps between 1 and 240),
  width           integer check (width is null or width between 1 and 4096),
  height          integer check (height is null or height between 1 and 4096),
  size_bytes      integer check (size_bytes is null or size_bytes between 1 and 52428800),
  uploaded_by     uuid not null default auth.uid() references auth.users(id),
  file_removed_at timestamptz,                     -- 감독님이 파일을 완전히 지운 시각 (정보 줄은 남음)
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  deleted_at      timestamptz,
  deleted_by      uuid references auth.users(id),
  constraint video_deleted_pair check ((deleted_at is null) = (deleted_by is null)),
  constraint video_source check (
    (kind = 'file' and path is not null and youtube_id is null and duration_sec is not null and duration_sec <= 65)
    or (kind = 'youtube' and youtube_id is not null and path is null and poster_path is null)),
  constraint video_file_removed check (file_removed_at is null or (kind = 'file' and deleted_at is not null))
);
create index videos_date on public.videos (video_date desc, created_at desc);

-- 시간 피드백: 영상의 몇 초에 단 말
create table public.video_notes (
  id          uuid primary key,
  video_id    uuid not null references public.videos(id),
  author_id   uuid not null default auth.uid() references auth.users(id),
  at_sec      numeric(8,2) not null check (at_sec between 0 and 43200),
  body        text not null check (char_length(btrim(body)) between 1 and 300),
  player_id   uuid references public.players(id),  -- 누구에게 하는 말인지 (선택)
  edited_at   timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  deleted_by  uuid references auth.users(id),
  constraint vnote_deleted_pair check ((deleted_at is null) = (deleted_by is null))
);
create index video_notes_video on public.video_notes (video_id, at_sec);

-- ---------------------------------------------------------------------
-- 3. 자동 시각, 변경 이력, 고칠 수 있는 범위 지키기
-- ---------------------------------------------------------------------
create trigger staff_touch       before update on public.staff       for each row execute function public.touch_updated_at();
create trigger videos_touch      before update on public.videos      for each row execute function public.touch_updated_at();
create trigger video_notes_touch before update on public.video_notes for each row execute function public.touch_updated_at();

create trigger staff_audit       after insert or update or delete on public.staff       for each row execute function public.audit_row();
create trigger videos_audit      after update or delete           on public.videos      for each row execute function public.audit_row();
create trigger video_notes_audit after update or delete           on public.video_notes for each row execute function public.audit_row();

-- 감독 락커: 만든 시각과 자리(role)는 고정
create or replace function public.staff_guard() returns trigger
language plpgsql as $$
begin
  if (new.id, new.role, new.created_at) is distinct from (old.id, old.role, old.created_at) then
    raise exception 'STAFF_IDENTITY_IS_FIXED';
  end if;
  return new;
end $$;
create trigger staff_guard before update on public.staff for each row execute function public.staff_guard();

-- 영상: 파일과 올린 사람은 고정. 파일 완전 삭제 표시는 감독님만, 되돌릴 수 없음.
create or replace function public.videos_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (new.id, new.kind, new.path, new.poster_path, new.youtube_id, new.duration_sec, new.fps,
      new.width, new.height, new.size_bytes, new.uploaded_by, new.created_at)
     is distinct from
     (old.id, old.kind, old.path, old.poster_path, old.youtube_id, old.duration_sec, old.fps,
      old.width, old.height, old.size_bytes, old.uploaded_by, old.created_at) then
    raise exception 'VIDEO_FILE_IS_FIXED';
  end if;
  if new.file_removed_at is distinct from old.file_removed_at then
    if old.file_removed_at is not null then raise exception 'VIDEO_FILE_ALREADY_REMOVED'; end if;
    if not public.is_admin() then raise exception 'ONLY_ADMIN_CAN_REMOVE_FILE'; end if;
  end if;
  return new;
end $$;
create trigger videos_guard before update on public.videos for each row execute function public.videos_guard();

-- 시간 피드백: 쓴 사람만 내용을 고친다. 영상, 시각, 쓴 사람은 고정.
create or replace function public.video_notes_guard() returns trigger
language plpgsql as $$
begin
  if (new.id, new.video_id, new.author_id, new.at_sec, new.created_at)
     is distinct from (old.id, old.video_id, old.author_id, old.at_sec, old.created_at) then
    raise exception 'NOTE_IDENTITY_IS_FIXED';
  end if;
  if (new.body, new.player_id) is distinct from (old.body, old.player_id) then
    if old.author_id <> (select auth.uid()) then
      raise exception 'ONLY_AUTHOR_CAN_EDIT';
    end if;
    new.edited_at := now();
  end if;
  return new;
end $$;
create trigger video_notes_guard before update on public.video_notes for each row execute function public.video_notes_guard();

-- ---------------------------------------------------------------------
-- 4. 권한 (RLS + 컬럼 권한). 표에서 줄을 지우는(DELETE) 권한은 누구에게도 주지 않는다.
-- ---------------------------------------------------------------------
alter table public.staff       enable row level security;
alter table public.videos      enable row level security;
alter table public.video_notes enable row level security;
revoke all on public.staff, public.videos, public.video_notes from anon, authenticated;

-- 감독 락커: 팀원 모두 보고, 감독님만 채우고 고친다
grant select, insert on public.staff to authenticated;
grant update (name, message, photo_path, deleted_at) on public.staff to authenticated;
create policy staff_read   on public.staff for select to authenticated using (public.is_member());
create policy staff_insert on public.staff for insert to authenticated with check (public.is_admin() and deleted_at is null);
create policy staff_update on public.staff for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- 영상: 팀원 모두 본다 / 감독님과 기록 담당이 올린다(자기 폴더 경로만) / 올린 사람과 감독님이 고치거나 지운다
grant select, insert on public.videos to authenticated;
grant update (title, video_date, memo, player_ids, deleted_at, deleted_by, file_removed_at) on public.videos to authenticated;
create policy videos_read   on public.videos for select to authenticated using (public.is_member());
create policy videos_insert on public.videos for insert to authenticated
  with check (public.is_recorder() and uploaded_by = (select auth.uid()) and deleted_at is null and file_removed_at is null
              and (path is null or split_part(path, '/', 1) = (select auth.uid())::text)
              and (poster_path is null or split_part(poster_path, '/', 1) = (select auth.uid())::text));
create policy videos_update on public.videos for update to authenticated
  using (public.is_recorder() and (uploaded_by = (select auth.uid()) or public.is_admin()))
  with check (deleted_by is null or deleted_by = (select auth.uid())
              or (public.is_admin() and file_removed_at is not null)); -- 남이 지운 영상의 파일 비우기

-- 시간 피드백: 팀원 모두 읽고 쓴다 / 쓴 사람은 고치고 지운다 / 감독님은 지운다
grant select, insert on public.video_notes to authenticated;
grant update (body, player_id, deleted_at, deleted_by) on public.video_notes to authenticated;
create policy vnotes_read   on public.video_notes for select to authenticated using (public.is_member());
create policy vnotes_insert on public.video_notes for insert to authenticated
  with check (public.is_member() and author_id = (select auth.uid()) and deleted_at is null);
create policy vnotes_update on public.video_notes for update to authenticated
  using (public.is_member() and (author_id = (select auth.uid()) or public.is_admin()))
  with check (deleted_by is null or deleted_by = (select auth.uid()));

-- ---------------------------------------------------------------------
-- 5. 영상 저장소 (비공개: 로그인한 팀원만 볼 수 있음, 한 파일 50MB까지)
--    영상은 올리기 전에 휴대폰·노트북에서 720p로 줄인다(1분에 약 10MB).
--    파일을 덮어쓰는 권한은 주지 않는다.
--    지우는 권한은 감독님에게만, 그것도 이미 삭제 표시한 영상의 파일에만 준다.
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('team-videos', 'team-videos', false, 52428800, array['video/mp4', 'image/jpeg'])
on conflict (id) do nothing;

create policy team_videos_read on storage.objects for select to authenticated
  using (bucket_id = 'team-videos' and public.is_member());
create policy team_videos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'team-videos' and public.is_recorder()
              and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy team_videos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'team-videos' and public.is_admin()
         and exists (select 1 from public.videos v
                     where (v.path = name or v.poster_path = name)
                       and v.deleted_at is not null));

-- 저장 공간을 얼마나 썼는지 (사진 + 영상 + 선수 사진, 바이트). 팀원만 볼 수 있다.
create or replace function public.storage_used_bytes() returns bigint
language sql stable security definer set search_path = '' as $$
  select case when public.is_member()
              then (select coalesce(sum((o.metadata ->> 'size')::bigint), 0) from storage.objects o)
         end
$$;
revoke all on function public.storage_used_bytes() from public, anon;
grant execute on function public.storage_used_bytes() to authenticated;

-- ---------------------------------------------------------------------
-- 6. 실시간 반영
-- ---------------------------------------------------------------------
alter publication supabase_realtime add table public.staff, public.videos, public.video_notes;

commit;

-- 확인: 표와 저장소가 만들어졌는지 (처음에는 표가 모두 0줄, 영상저장소 1)
select 'staff' as 표, count(*) as 줄 from public.staff
union all select 'videos', count(*) from public.videos
union all select 'video_notes', count(*) from public.video_notes
union all select '영상저장소', count(*) from storage.buckets where id = 'team-videos';
