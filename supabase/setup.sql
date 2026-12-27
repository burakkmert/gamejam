-- Supabase ilk kurulum: üç özel kova ve tabloların herkese açık API'den (PostgREST, Data API) kapatılması.
-- Migrasyonlardan (npx prisma migrate deploy) SONRA bir kez çalıştırılır; tekrar çalıştırılabilir.

-- 1. Üç özel kova. Boyut sınırı uygulamanın en büyük dosyasıdır (25 MB); türü ve içerik imzasını uygulama denetler.
insert into storage.buckets (id, name, public, file_size_limit)
values
  ('gamejam-public', 'gamejam-public', false, 26214400),
  ('gamejam-private', 'gamejam-private', false, 26214400),
  ('gamejam-games', 'gamejam-games', false, 26214400)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

-- 2. Uygulama veritabanına yalnızca kendi bağlantısıyla (postgres) erişir. "public" şemasındaki tablolar
--    Supabase'in anon / authenticated rolleriyle okunamasın: yetkiler geri alınır, RLS açılır (politika yok).
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema public from anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated;

do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t.tablename);
  end loop;
end $$;
