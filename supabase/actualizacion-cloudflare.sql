-- Vendia · mudanza a Cloudflare (2026-12-18)
-- Pegar en Supabase → SQL Editor → Run, DESPUÉS de poner FCM_SERVICE_ACCOUNT en Cloudflare.
-- Cambia la dirección que usan la lectura de Meta cada hora y los avisos a la app de celular.

update public.app_internal set value = 'https://vendia.nodoapp.workers.dev' where key = 'site_url';

-- Debe mostrar: site_url | https://vendia.nodoapp.workers.dev
select key, value from public.app_internal where key = 'site_url';
