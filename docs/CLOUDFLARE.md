# Vendia en Cloudflare: guía paso a paso

> Preparado el 2026-12-18. Vercel **sigue funcionando** mientras tanto: nada de esto apaga lo que ya existe.

## Cómo queda armado

- Vendia se arma con **OpenNext** (`npm run cf:build`) y corre en **Cloudflare Workers** con el nombre **«vendia»**.
- Va en la **misma cuenta de Cloudflare de Nodo** (subdominio «nodoapp»; Nodo es el proyecto «app»).
- Dirección: **`https://vendia.nodoapp.workers.dev`**. Más adelante se le pondrá un **dominio propio**.
- El servidor corre junto a la base de Supabase (São Paulo), como en Vercel (`placement` en `wrangler.jsonc`).
- Caché de las landings: **KV** y **D1** de Cloudflare (gratis, sin tarjeta). Publicar o editar la limpia al instante.
- Tarea diaria: el reloj de Cloudflare (`cloudflare/worker.ts`), **apagada** (`CRON_ACTIVO = "no"`) hasta la mudanza final.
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

## Paso 3 · Conectar GitHub (Rodrigo)

1. **Workers y Pages** → **Crear** (Create) → **Importar un repositorio** (Import a repository) → elige **Vendia**.
   Vendia está en la cuenta de GitHub **TrackMeta** (Nodo está en otra). Si no aparece, toca agregar cuenta de GitHub y dale permiso a TrackMeta → Vendia.
2. Nombre del proyecto: **`vendia`**. Tiene que ser igual al de `wrangler.jsonc`. No toques el proyecto «app»: es Nodo.
3. Comando de armado (Build command): `npx opennextjs-cloudflare build`
4. Comando de despliegue (Deploy command): `npx opennextjs-cloudflare deploy`
5. Rama: **main**.

## Paso 4 · Variables (Rodrigo, con `.env.local` abierto en el Bloc de notas)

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
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_SITE_URL` | los mismos valores de la tabla A |
| `SUPABASE_SECRET_KEY` | `.env.local` |
| `APP_ENCRYPTION_KEY` | `.env.local`: **el mismo de Vercel**, o no se podrán leer los tokens de Meta ya guardados |
| `CRON_SECRET` | `.env.local`: el mismo de Vercel |
| `FCM_SERVICE_ACCOUNT` | Vercel → Settings → Environment Variables (avisos de la app de celular) |
| `PRICE_TEST_SECRET` | Vercel, si existe allí |

## Paso 5 · Permitir el inicio de sesión (Rodrigo)

En Supabase → **Authentication** → **URL Configuration** → **Redirect URLs** → agrega `https://vendia.nodoapp.workers.dev/**`.

## Paso 6 · Probar (Claude)

- Landings, pedido de prueba, panel, Meta y la app de celular.
- En Cloudflare → vendia → **Métricas** (Metrics): el **tiempo de CPU** por visita.
  - Menos de 10 ms → se queda gratis.
  - Si aparecen errores 1102 → plan de 5 dólares **antes** de mover los anuncios.

## Paso 7 · Mudanza final (cuando todo esté probado)

1. `wrangler.jsonc` → `"CRON_ACTIVO": "si"` (tarea diaria en Cloudflare). Quitar el cron de `vercel.json`.
2. Supabase (SQL): cambiar `site_url` (lectura de Meta cada hora y avisos) a la dirección de Cloudflare.
3. Cambiar los links de los anuncios de Meta a la dirección nueva.
4. App de celular: cambiar la dirección en `app-android` y generar el APK de nuevo.
5. Dejar Vercel unas semanas de respaldo y después borrar el proyecto.

## Si algo falla al desplegar

- **Error con `placement`:** cambiar `"placement": { "region": "aws:sa-east-1" }` por `"placement": { "mode": "smart" }`.
- **`proxy.ts`:** en OpenNext es "experimental". Si los dominios o la sesión fallan, revisar los registros (Observability).
