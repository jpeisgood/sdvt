-- =====================================================================
-- SDVT 4단계: 피드백존(훈련일지 + 댓글)과 포토존(사진, 앨범, 좋아요, 댓글)
--   0002_matches_plays.sql 다음에 한 번만 실행한다.
--   새 표와 사진 저장소만 만든다. 이미 있는 기록은 건드리지 않는다.
--   중간에 하나라도 실패하면 전부 취소된다(begin ~ commit).
--
--   지키는 원칙
--   - 글, 댓글, 사진, 앨범은 지워도 "삭제 표시"만 한다. 실제 줄은 남는다.
--     (좋아요만 눌렀다 취소할 수 있게 실제로 지운다)
--   - 내용은 쓴 사람만 고친다. 감독님(관리자)은 삭제 표시와 ⭐ 표시만 한다.
--   - 사진 파일은 로그인한 팀원만 볼 수 있다(비공개 저장소). 바깥에는 공개되지 않는다.
-- =====================================================================
begin;

-- ---------------------------------------------------------------------
-- 1. 훈련일지
-- ---------------------------------------------------------------------
create table public.training_logs (
  id            uuid primary key,                -- 쓴 기기가 만든 id (다시 보내도 한 번만 저장)
  author_id     uuid not null default auth.uid() references auth.users(id),
  practice_date date not null,
  good          text check (good is null or char_length(good) <= 500),       -- 잘한 점
  improve       text check (improve is null or char_length(improve) <= 500), -- 아쉬운 점
  next_goal     text check (next_goal is null or char_length(next_goal) <= 500), -- 다음 목표
  note          text check (note is null or char_length(note) <= 1500),     -- 자유 칸
  edited_at     timestamptz,                    -- 내용을 고친 시각
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz,
  deleted_by    uuid references auth.users(id),
  constraint log_deleted_pair check ((deleted_at is null) = (deleted_by is null)),
  constraint log_not_empty check (
    coalesce(char_length(btrim(good)), 0) + coalesce(char_length(btrim(improve)), 0)
    + coalesce(char_length(btrim(next_goal)), 0) + coalesce(char_length(btrim(note)), 0) > 0)
);
create index training_logs_date on public.training_logs (practice_date desc, created_at desc);

-- ---------------------------------------------------------------------
-- 2. 포토존: 앨범과 사진
-- ---------------------------------------------------------------------
create table public.photo_albums (
  id          uuid primary key,
  title       text not null check (char_length(btrim(title)) between 1 and 40),
  album_date  date,
  created_by  uuid not null default auth.uid() references auth.users(id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  deleted_by  uuid references auth.users(id),
  constraint album_deleted_pair check ((deleted_at is null) = (deleted_by is null))
);

create table public.photos (
  id          uuid primary key,
  path        text not null unique,              -- team-photos 저장소 안의 경로: <올린 사람 id>/<사진 id>.jpg
  width       integer check (width is null or width between 1 and 10000),
  height      integer check (height is null or height between 1 and 10000),
  size_bytes  integer check (size_bytes is null or size_bytes between 1 and 2097152),
  taken_date  date not null,                     -- 사진 날짜 (목록은 이 날짜순)
  album_id    uuid references public.photo_albums(id),
  caption     text check (caption is null or char_length(caption) <= 200),
  player_ids  uuid[] not null default '{}' check (cardinality(player_ids) <= 30), -- 사진에 나온 선수
  starred     boolean not null default false,    -- ⭐ 홈 슬라이드 (감독님만)
  starred_at  timestamptz,
  uploaded_by uuid not null default auth.uid() references auth.users(id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  deleted_by  uuid references auth.users(id),
  constraint photo_deleted_pair check ((deleted_at is null) = (deleted_by is null)),
  constraint photo_star_pair check (starred = (starred_at is not null))
);
create index photos_date on public.photos (taken_date desc, created_at desc);
create index photos_album on public.photos (album_id);

create table public.photo_likes (
  photo_id   uuid not null references public.photos(id),
  user_id    uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  primary key (photo_id, user_id)
);

-- ---------------------------------------------------------------------
-- 3. 댓글 (훈련일지와 사진 공용: 둘 중 하나에만 단다)
-- ---------------------------------------------------------------------
create table public.comments (
  id          uuid primary key,
  log_id      uuid references public.training_logs(id),
  photo_id    uuid references public.photos(id),
  author_id   uuid not null default auth.uid() references auth.users(id),
  body        text not null check (char_length(btrim(body)) between 1 and 500),
  edited_at   timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  deleted_by  uuid references auth.users(id),
  constraint comment_target check (num_nonnulls(log_id, photo_id) = 1),
  constraint comment_deleted_pair check ((deleted_at is null) = (deleted_by is null))
);
create index comments_log on public.comments (log_id, created_at);
create index comments_photo on public.comments (photo_id, created_at);

-- ---------------------------------------------------------------------
-- 4. 자동 시각, 변경 이력, 고칠 수 있는 범위 지키기
-- ---------------------------------------------------------------------
create trigger training_logs_touch before update on public.training_logs for each row execute function public.touch_updated_at();
create trigger photo_albums_touch  before update on public.photo_albums  for each row execute function public.touch_updated_at();
create trigger photos_touch        before update on public.photos        for each row execute function public.touch_updated_at();
create trigger comments_touch      before update on public.comments      for each row execute function public.touch_updated_at();

create trigger training_logs_audit after update or delete on public.training_logs for each row execute function public.audit_row();
create trigger photo_albums_audit  after update or delete on public.photo_albums  for each row execute function public.audit_row();
create trigger photos_audit        after update or delete on public.photos        for each row execute function public.audit_row();
create trigger comments_audit      after update or delete on public.comments      for each row execute function public.audit_row();

-- 훈련일지: 쓴 사람만 내용을 고친다. 관리자는 삭제 표시/복구만.
create or replace function public.training_logs_guard() returns trigger
language plpgsql as $$
begin
  if (new.id, new.author_id, new.created_at) is distinct from (old.id, old.author_id, old.created_at) then
    raise exception 'LOG_IDENTITY_IS_FIXED';
  end if;
  if (new.practice_date, new.good, new.improve, new.next_goal, new.note)
     is distinct from (old.practice_date, old.good, old.improve, old.next_goal, old.note) then
    if old.author_id <> (select auth.uid()) then
      raise exception 'ONLY_AUTHOR_CAN_EDIT';
    end if;
    new.edited_at := now();
  end if;
  return new;
end $$;
create trigger training_logs_guard before update on public.training_logs for each row execute function public.training_logs_guard();

-- 댓글: 쓴 사람만 내용을 고친다.
create or replace function public.comments_guard() returns trigger
language plpgsql as $$
begin
  if (new.id, new.log_id, new.photo_id, new.author_id, new.created_at)
     is distinct from (old.id, old.log_id, old.photo_id, old.author_id, old.created_at) then
    raise exception 'COMMENT_IDENTITY_IS_FIXED';
  end if;
  if new.body is distinct from old.body then
    if old.author_id <> (select auth.uid()) then
      raise exception 'ONLY_AUTHOR_CAN_EDIT';
    end if;
    new.edited_at := now();
  end if;
  return new;
end $$;
create trigger comments_guard before update on public.comments for each row execute function public.comments_guard();

-- 앨범: 만든 사람과 시각은 고정
create or replace function public.photo_albums_guard() returns trigger
language plpgsql as $$
begin
  if (new.id, new.created_by, new.created_at) is distinct from (old.id, old.created_by, old.created_at) then
    raise exception 'ALBUM_IDENTITY_IS_FIXED';
  end if;
  return new;
end $$;
create trigger photo_albums_guard before update on public.photo_albums for each row execute function public.photo_albums_guard();

-- 사진: 파일과 올린 사람은 고정, ⭐는 관리자만
create or replace function public.photos_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (new.id, new.path, new.width, new.height, new.size_bytes, new.uploaded_by, new.created_at)
     is distinct from (old.id, old.path, old.width, old.height, old.size_bytes, old.uploaded_by, old.created_at) then
    raise exception 'PHOTO_FILE_IS_FIXED';
  end if;
  if (new.starred, new.starred_at) is distinct from (old.starred, old.starred_at) and not public.is_admin() then
    raise exception 'ONLY_ADMIN_CAN_STAR';
  end if;
  return new;
end $$;
create trigger photos_guard before update on public.photos for each row execute function public.photos_guard();

-- ---------------------------------------------------------------------
-- 5. 권한 (RLS + 컬럼 권한)
--    DELETE 권한은 좋아요 취소에만 준다. 나머지는 삭제 표시만 가능.
-- ---------------------------------------------------------------------
alter table public.training_logs enable row level security;
alter table public.photo_albums  enable row level security;
alter table public.photos        enable row level security;
alter table public.photo_likes   enable row level security;
alter table public.comments      enable row level security;
revoke all on public.training_logs, public.photo_albums, public.photos, public.photo_likes, public.comments
  from anon, authenticated;

-- 훈련일지: 팀원 모두 읽고 쓴다 / 쓴 사람은 고치고 지운다 / 관리자는 지운다
grant select, insert on public.training_logs to authenticated;
grant update (practice_date, good, improve, next_goal, note, deleted_at, deleted_by) on public.training_logs to authenticated;
create policy logs_read   on public.training_logs for select to authenticated using (public.is_member());
create policy logs_insert on public.training_logs for insert to authenticated
  with check (public.is_member() and author_id = (select auth.uid()) and deleted_at is null);
create policy logs_update on public.training_logs for update to authenticated
  using (public.is_member() and (author_id = (select auth.uid()) or public.is_admin()))
  with check (deleted_by is null or deleted_by = (select auth.uid()));

-- 댓글: 같은 규칙
grant select, insert on public.comments to authenticated;
grant update (body, deleted_at, deleted_by) on public.comments to authenticated;
create policy comments_read   on public.comments for select to authenticated using (public.is_member());
create policy comments_insert on public.comments for insert to authenticated
  with check (public.is_member() and author_id = (select auth.uid()) and deleted_at is null);
create policy comments_update on public.comments for update to authenticated
  using (public.is_member() and (author_id = (select auth.uid()) or public.is_admin()))
  with check (deleted_by is null or deleted_by = (select auth.uid()));

-- 앨범: 팀원 모두 만든다 / 만든 사람과 관리자가 이름을 고치거나 지운다
grant select, insert on public.photo_albums to authenticated;
grant update (title, album_date, deleted_at, deleted_by) on public.photo_albums to authenticated;
create policy albums_read   on public.photo_albums for select to authenticated using (public.is_member());
create policy albums_insert on public.photo_albums for insert to authenticated
  with check (public.is_member() and created_by = (select auth.uid()) and deleted_at is null);
create policy albums_update on public.photo_albums for update to authenticated
  using (public.is_member() and (created_by = (select auth.uid()) or public.is_admin()))
  with check (deleted_by is null or deleted_by = (select auth.uid()));

-- 사진: 팀원 모두 올린다(자기 폴더 경로만) / 올린 사람과 관리자가 고치거나 지운다
grant select, insert on public.photos to authenticated;
grant update (taken_date, album_id, caption, player_ids, starred, starred_at, deleted_at, deleted_by)
  on public.photos to authenticated;
create policy photos_read   on public.photos for select to authenticated using (public.is_member());
create policy photos_insert on public.photos for insert to authenticated
  with check (public.is_member() and uploaded_by = (select auth.uid()) and deleted_at is null
              and starred = false and split_part(path, '/', 1) = (select auth.uid())::text);
create policy photos_update on public.photos for update to authenticated
  using (public.is_member() and (uploaded_by = (select auth.uid()) or public.is_admin()))
  with check (deleted_by is null or deleted_by = (select auth.uid()));

-- 좋아요: 자기 것만 누르고 취소한다
grant select, insert, delete on public.photo_likes to authenticated;
create policy likes_read   on public.photo_likes for select to authenticated using (public.is_member());
create policy likes_insert on public.photo_likes for insert to authenticated
  with check (public.is_member() and user_id = (select auth.uid()));
create policy likes_delete on public.photo_likes for delete to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------
-- 6. 사진 저장소 (비공개: 로그인한 팀원만 볼 수 있음, 한 장 2MB까지)
--    사진은 올리기 전에 휴대폰에서 긴 변 1600px로 줄인다.
--    파일을 고치거나 지우는 권한은 주지 않는다(사진 삭제는 삭제 표시).
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('team-photos', 'team-photos', false, 2097152, array['image/jpeg'])
on conflict (id) do nothing;

create policy team_photos_read on storage.objects for select to authenticated
  using (bucket_id = 'team-photos' and public.is_member());
create policy team_photos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'team-photos' and public.is_member()
              and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ---------------------------------------------------------------------
-- 7. 실시간 반영
-- ---------------------------------------------------------------------
alter publication supabase_realtime add table
  public.training_logs, public.comments, public.photo_albums, public.photos, public.photo_likes;

commit;

-- 확인: 표가 만들어졌는지 (처음에는 모두 0줄)
select 'training_logs' as 표, count(*) as 줄 from public.training_logs
union all select 'comments', count(*) from public.comments
union all select 'photo_albums', count(*) from public.photo_albums
union all select 'photos', count(*) from public.photos
union all select 'photo_likes', count(*) from public.photo_likes;
