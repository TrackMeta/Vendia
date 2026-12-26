# Vendia en Cloudflare: guía paso a paso

> Preparado y publicado el 2026-12-18. **Desde ese día Vendia vive en Cloudflare**; Vercel queda unas semanas de respaldo.

## Cómo queda armado

- Vendia se arma con **OpenNext** (`npm run cf:build`) y corre en **Cloudflare Workers** con el nombre **«vendia»**.
- Va en la **misma cuenta de Cloudflare de Nodo** (subdominio «nodoapp»; Nodo es el proyecto «app»).
- Dirección: **`https://vendia.nodoapp.workers.dev`**. Más adelante se le pondrá un **dominio propio**.
- El servidor corre junto a la base de Supabase (São Paulo), como en Vercel (`placement` en `wrangler.jsonc`).
- Caché de las landings: **KV** de Cloudflare (gratis, sin tarjeta). Publicar o editar la limpia en menos de ~1 minuto. (El D1 «vendia-cache» ya no se usa: quedó en EE. UU. y sumaba ~150 ms por visita.)
- **Landings: las entrega el «recepcionista»** (`cloudflare/recepcion`, proyecto **«tienda»** → `https://tienda.nodoapp.workers.dev`),
  un programa de 6 KB que guarda la página ya armada. Tras una pausa la primera visita baja de ~1.6 s a ~0.7 s, porque no espera a que se prenda Vendia (11 MB).
  - Al publicar o editar en el panel, Vendia le avisa (`src/modules/landing/cache.ts`) y la copia se renueva; en otras ciudades puede tardar hasta 1 minuto.
  - Landings con prueba A/B o de precio, y links con ángulo (`?a=`): pasan siempre por Vendia.
  - Guarda también el JS y CSS de cada página: una versión nueva de Vendia no rompe las copias.
  - Los links con la dirección de Vendia (`/p/…`) siguen funcionando. Para apagarlo: `NEXT_PUBLIC_LANDINGS_URL` vacía en las variables de armado.
  - Se publica solo desde GitHub: directorio raíz `cloudflare/recepcion`, comando `npx wrangler deploy`, sin variables.
- Tarea diaria: el reloj de Cloudflare (`cloudflare/worker.ts`), **encendida** (`CRON_ACTIVO = "si"`). Vercel ya no tiene cron.
- **Dominios propios**: ocultos en Cloudflare. Requieren que Vendia tenga su propio dominio (Cloudflare for SaaS).
- Plan **gratis** para empezar. Si algo se pasa de los 10 ms por visita (error 1102), se pasa al plan de 5 dólares (es por cuenta: cubre también a Nodo).

> ⚠️ **Nunca subir un armado hecho en la computadora** (`npm run cf:deploy` en local). Ese armado lleva adentro las claves de
> `.env.local`. Siempre se sube desde GitHub (paso 4), donde ese archivo no existe.

## Paso 1 · Entrar a la cuenta (Rodrigo)

1. Entra a **dash.cloudflare.com** con la cuenta de **Nodo** (no hace falta crear otra).
2. **No cambies el subdominio de la cuenta** («nodoapp»): se rompería la dirección de Nodo.

## Paso 2 · Pasar los datos de la caché (Rodrigo → Claude) ✅ hecho el 2026-12-18

1. Menú → **Almacenamiento y bases de datos** (Storage & Databases) → **KV** → **Crear** (Create) → nombre **`vendia-cache`**.
2. Menú → **Almacenamiento y bases de datos** → **D1** → **Crear** → nombre **`vendia-cache`**.
3. Copia el **ID** de cada uno y pásaselo a Claude: no son secretos. Claude los pone en `wrangler.jsonc`.

## Paso 3 · Conectar GitHub (Rodrigo) ✅ hecho el 2026-12-18

1. **Workers y Pages** → **Crear** (Create) → **Importar un repositorio** (Import a repository) → elige **Vendia**.
   Vendia está en la cuenta de GitHub **TrackMeta** (Nodo está en otra). Si no aparece, toca agregar cuenta de GitHub y dale permiso a TrackMeta → Vendia.
2. Nombre del proyecto: **`vendia`**. Tiene que ser igual al de `wrangler.jsonc`. No toques el proyecto «app»: es Nodo.
3. Comando de armado (Build command): `npx opennextjs-cloudflare build`
4. Comando de despliegue (Deploy command): `npx opennextjs-cloudflare deploy`
5. Rama: **main**.

## Paso 4 · Variables (Rodrigo, con `.env.local` abierto en el Bloc de notas) ✅ A y los 3 primeros secretos de B, 2026-12-18

Nunca pegues estos valores en el chat: se copian directo de un lado al otro.

**A. Variables del armado** (Settings → Build → Variables and secrets):

| Nombre | Valor |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | el de `.env.local` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | el de `.env.local` |
| `NEXT_PUBLIC_SITE_URL` | `https://vendia.nodoapp.workers.dev` |

**B. Variables del servidor** (Settings → Variables and Secrets), todas como tipo **Secreto** (Secret):

| Nombre | De dónde sale |
|---|---|
| `SUPABASE_SECRET_KEY` | `.env.local` |
| `APP_ENCRYPTION_KEY` | `.env.local`: **el mismo de Vercel**, o no se podrán leer los tokens de Meta ya guardados |
| `CRON_SECRET` | `.env.local`: el mismo de Vercel |
| `FCM_SERVICE_ACCOUNT` | Vercel → Settings → Environment Variables (avisos de la app de celular) · **pendiente** |
| `PRICE_TEST_SECRET` | Vercel, si existe allí (si no está, Vendia usa una derivada de `SUPABASE_SECRET_KEY`) · **pendiente** |

## Paso 5 · Permitir el inicio de sesión (Rodrigo) ✅ hecho el 2026-12-18

En Supabase → **Authentication** → **URL Configuration** → **Redirect URLs** → agrega `https://vendia.nodoapp.workers.dev/**`.

## Paso 6 · Probar (Claude)

- Landings, pedido de prueba, panel, Meta y la app de celular.
- En Cloudflare → vendia → **Métricas** (Metrics): el **tiempo de CPU** por visita.
  - Menos de 10 ms → se queda gratis.
  - Si aparecen errores 1102 → plan de 5 dólares **antes** de mover los anuncios.

## Paso 7 · Mudanza final (decidida el 2026-12-18)

Hecho por Claude:
- ✅ Tarea diaria encendida en Cloudflare (`CRON_ACTIVO = "si"`) y quitada de `vercel.json`.
- ✅ App de celular apuntando a `vendia.nodoapp.workers.dev` (el APK nuevo lo arma GitHub Actions solo).
- ✅ SQL listo: `supabase/actualizacion-cloudflare.sql`.

Pendiente de Rodrigo, en este orden:
1. Cloudflare → vendia → Configuración → Variables y secretos de runtime: `FCM_SERVICE_ACCOUNT` (y `PRICE_TEST_SECRET` si existe), copiados de Vercel.
2. Supabase → SQL Editor: pegar `supabase/actualizacion-cloudflare.sql` → Run.
3. Supabase → Authentication → URL Configuration → **Site URL**: `https://vendia.nodoapp.workers.dev`.
4. Instalar el APK nuevo (GitHub → Releases → Vendia.apk).
5. Cambiar los links de los anuncios de Meta (si hay) a `https://vendia.nodoapp.workers.dev/p/...`.
6. Mirar Métricas (tiempo de CPU) antes de subir el gasto en anuncios.
7. En unas semanas: quitar las URL de Vercel en Supabase y borrar el proyecto de Vercel.

Cuando Vendia tenga **dominio propio** se repiten: SQL de `site_url`, Site URL de Supabase, APK y links de anuncios.

## Si algo falla al desplegar

- **Error con `placement`:** cambiar `"placement": { "region": "aws:sa-east-1" }` por `"placement": { "mode": "smart" }`.
- **`proxy.ts`:** en OpenNext es "experimental". Si los dominios o la sesión fallan, revisar los registros (Observability).
