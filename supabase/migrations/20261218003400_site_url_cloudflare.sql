-- Mudanza a Cloudflare (2026-12-18): el reloj horario de Meta (vendia-meta-sync) y los avisos
-- a la app de celular (notification_push_dispatch) llaman a la dirección nueva de Vendia.
update public.app_internal set value = 'https://vendia.nodoapp.workers.dev' where key = 'site_url';
