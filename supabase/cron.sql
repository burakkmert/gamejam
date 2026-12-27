-- Zamanlanmış işler: Supabase pg_cron + pg_net, dakikada bir POST /api/cron/jobs.
-- Vercel Hobby'de cron günde bir kez çalışabildiği için zamanlayıcı veritabanındadır.
--
-- Çalıştırma (bir kez, Supabase SQL Editor ya da psql ile). Gizli değer bu dosyaya YAZILMAZ: önce Vault'a
-- ayrı bir komutla girilir (docs/deployment.md, "Zamanlayıcı"):
--   select vault.create_secret('<CRON_SECRET>', 'gamejam_cron_secret', 'Game Jam /api/cron/jobs anahtarı');
--   select vault.create_secret('https://<uygulama>.vercel.app/api/cron/jobs', 'gamejam_cron_url', 'Game Jam iş adresi');
--
-- Not (Supabase belgesi): pg_net isteği gönderilene kadar başlıklar net.http_request_queue tablosunda düz metin
-- durur; veritabanına giriş yetkisi olan herkes görebilir. Bu yüzden veritabanı şifresi yalnızca yöneticidedir.

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Aynı adla önceki iş varsa kaldırılır (dosya tekrar çalıştırılabilir).
select cron.unschedule(jobid) from cron.job where jobname = 'gamejam-isler';

select cron.schedule(
  'gamejam-isler',
  '* * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'gamejam_cron_url'),
    body := '{}'::jsonb,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'gamejam_cron_secret')
    ),
    timeout_milliseconds := 60000
  ) as request_id;
  $$
);

-- Kontrol:
--   select * from cron.job_run_details where jobid = (select jobid from cron.job where jobname = 'gamejam-isler')
--     order by start_time desc limit 5;
--   select id, status_code, error_msg, created from net._http_response order by created desc limit 5;
-- Kapatmak için: select cron.unschedule('gamejam-isler');
