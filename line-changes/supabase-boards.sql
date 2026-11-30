-- מצגת לשינוי בקו · "הלוחות שלי" (30.11.2026): לוחות שמורים בחשבון, וגם התמונות שבהם.
-- מריצים פעם אחת ב-Supabase (SQL Editor) של הפרויקט של האתר — אותו פרויקט של משחק הקווים.
-- כל אחד רואה ומשנה רק את השורות והתמונות שלו (RLS). אפשר להריץ שוב בלי נזק.

-- ===== הלוחות =====
create table if not exists public.lc_boards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  q text not null default '' check (char_length(q) <= 4000),          -- הכתובת של הלוח (?m=tt&c=...)
  edits jsonb not null default '{}'::jsonb check (pg_column_size(edits) <= 400000),   -- העיצוב והעריכות
  imgs text[] not null default '{}' check (cardinality(imgs) <= 60),  -- מזהי התמונות (בתיקייה lc-images/<user_id>/)
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists lc_boards_user on public.lc_boards (user_id, updated_at desc);
alter table public.lc_boards enable row level security;

drop policy if exists "lc own read" on public.lc_boards;
drop policy if exists "lc own add" on public.lc_boards;
drop policy if exists "lc own change" on public.lc_boards;
drop policy if exists "lc own delete" on public.lc_boards;
create policy "lc own read"   on public.lc_boards for select to authenticated using (user_id = auth.uid());
create policy "lc own add"    on public.lc_boards for insert to authenticated with check (user_id = auth.uid());
create policy "lc own change" on public.lc_boards for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "lc own delete" on public.lc_boards for delete to authenticated using (user_id = auth.uid());
revoke all on public.lc_boards from anon;
grant select, insert, update, delete on public.lc_boards to authenticated;

-- עד 50 לוחות לחשבון, ותאריך העדכון
create or replace function public.lc_boards_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' and (select count(*) from public.lc_boards where user_id = new.user_id) >= 50 then
    raise exception 'too many boards';
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists lc_boards_guard on public.lc_boards;
create trigger lc_boards_guard before insert or update on public.lc_boards
  for each row execute function public.lc_boards_guard();

-- ===== התמונות (Storage, פרטי) =====
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('lc-images', 'lc-images', false, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists "lc img read" on storage.objects;
drop policy if exists "lc img add" on storage.objects;
drop policy if exists "lc img change" on storage.objects;
drop policy if exists "lc img delete" on storage.objects;
create policy "lc img read"   on storage.objects for select to authenticated using (bucket_id = 'lc-images' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "lc img add"    on storage.objects for insert to authenticated with check (bucket_id = 'lc-images' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "lc img change" on storage.objects for update to authenticated using (bucket_id = 'lc-images' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "lc img delete" on storage.objects for delete to authenticated using (bucket_id = 'lc-images' and (storage.foldername(name))[1] = auth.uid()::text);
