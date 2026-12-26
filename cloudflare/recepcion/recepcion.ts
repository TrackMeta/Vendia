// «Recepcionista» de las landings → https://tienda.nodoapp.workers.dev
// Un programa chiquito que entrega la landing ya armada, para que la primera visita tras una pausa
// no espere a que se prenda Vendia (11 MB). Medido desde Lima el 2026-12-26: 0.66 s contra 1.56 s.
// Sin dependencias a propósito: lo que lo hace rápido es que casi no pesa.

type Fetcher = { fetch(request: Request): Promise<Response> };
/** html: la página · link: su cabecera de precarga · at: cuándo se armó · archivosAt: cuándo se respaldaron su JS y CSS */
type Pagina = { html: string; link: string | null; at: number; archivosAt: number };
type Kv = {
  get(key: string, options: { type: "json"; cacheTtl: number }): Promise<unknown>;
  getWithMetadata(key: string, options: { type: "stream" }): Promise<{ value: ReadableStream | null; metadata: unknown }>;
  put(key: string, value: string | ArrayBuffer, options: { expirationTtl: number; metadata?: unknown }): Promise<void>;
  delete(key: string): Promise<void>;
};
export type Env = { VENDIA: Fetcher; PAGINAS: Kv };
type Ctx = { waitUntil(promise: Promise<unknown>): void };

const LANDING = /^\/p\/[a-z0-9-]+\/[a-z0-9-]+$/;
/** Vendia pone esta marca solo en las páginas iguales para todos (sin prueba A/B ni de precio). */
export const MARCA = 'name="vd-recepcion"';
/** Pide a Vendia los datos directo de la base, sin su caché (que tarda hasta 1 minuto en enterarse de un cambio). */
export const PEDIR_FRESCA = "x-recepcion-fresca";
/** Dirección interna: solo se llega por el enlace de Vendia (en internet el nombre siempre es *.workers.dev). */
export const RENOVAR_URL = "https://recepcion.interno/renovar";
/** Parámetros que cambian lo que se ve: esas visitas van a Vendia. Los de anuncios (utm_*, fbclid…) no cambian nada. */
export const CAMBIAN_LA_PAGINA = ["a", "angulo", "vab", "_rsc"];
/** Lo que una landing necesita de Vendia. El panel no se abre por esta dirección. */
const DE_VENDIA = ["/_next/", "/api/", "/p/", "/icons/", "/brands/", "/ubigeo-pe.json"];

const HORA_MS = 60 * 60_000;
const DIA_S = 24 * 60 * 60;
/** Respaldo por si algo cambió sin aviso; publicar o editar la renueva al momento. KV gratis: 1000 escrituras al día. */
const REFRESCAR_MS = HORA_MS;
const GUARDAR_PAGINA_S = 3 * DIA_S;
/** Más que la página: una página guardada nunca se queda sin sus archivos cuando se publica otra versión de Vendia. */
const GUARDAR_ARCHIVO_S = 7 * DIA_S;
const RESPALDAR_CADA_MS = 3 * DIA_S * 1000;
const REINTENTAR_ARCHIVOS_MS = 5 * 60_000;
/** Copia en la ciudad del visitante. Es lo que puede tardar en verse un cambio publicado. */
const COPIA_CERCANA_S = 60;
/** Cloudflare gratis permite 50 pedidos por visita: tope de archivos y de landings por aviso. */
const MAX_ARCHIVOS = 20;
const MAX_RENOVAR = 10;

/** Landings que se pusieron al día hace poco tras una versión nueva de Vendia. */
const puestaAlDia = new Map<string, number>();

const clavePagina = (path: string) => `recepcion/pagina${path}`;
const claveArchivo = (path: string) => `recepcion/archivo${path}`;

function responder(pagina: Pagina): Response {
  const headers = new Headers({
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "private, no-cache, no-store, max-age=0, must-revalidate",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "X-Recepcion": "guardada",
  });
  if (pagina.link) headers.set("Link", pagina.link);
  return new Response(pagina.html, { headers });
}

const esPagina = (res: Response) => res.status === 200 && Boolean(res.headers.get("content-type")?.includes("text/html")) && !res.headers.has("set-cookie");

/** Pide a Vendia la página limpia (sin datos de ninguna visita). null si no se puede guardar. */
async function armar(path: string, origin: string, env: Env, archivosAt = 0): Promise<Pagina | null> {
  const res = await env.VENDIA.fetch(new Request(origin + path, { redirect: "manual", headers: { [PEDIR_FRESCA]: "1" } }));
  if (!esPagina(res)) return null;
  const html = await res.text();
  return html.includes(MARCA) ? { html, link: res.headers.get("link"), at: Date.now(), archivosAt } : null;
}

const archivosDe = (html: string) => [...new Set(html.match(/\/_next\/static\/[\w./~-]+\.(?:js|css)/g) ?? [])].sort();

/** Guarda la página y, si hace falta, respalda su JS y CSS (cambian de nombre con cada versión de Vendia). */
async function guardar(path: string, origin: string, env: Env, pagina: Pagina, anterior: Pagina | null, respaldar: boolean): Promise<void> {
  const archivos = archivosDe(pagina.html);
  const mismos = anterior !== null && archivosDe(anterior.html).join() === archivos.join();
  const falta = !mismos || Date.now() - pagina.archivosAt > RESPALDAR_CADA_MS;
  if (falta && !respaldar) pagina.archivosAt = 0; // queda anotado: los respalda la próxima visita
  if (falta && respaldar) {
    const copias = await Promise.allSettled(
      archivos.slice(0, MAX_ARCHIVOS).map(async (a) => {
        const res = await env.VENDIA.fetch(new Request(origin + a));
        if (!res.ok) throw new Error(`${res.status} ${a}`);
        await env.PAGINAS.put(claveArchivo(a), await res.arrayBuffer(), { expirationTtl: GUARDAR_ARCHIVO_S, metadata: { tipo: res.headers.get("content-type") } });
      }),
    );
    pagina.archivosAt = copias.every((c) => c.status === "fulfilled") ? Date.now() : 0;
  }
  await env.PAGINAS.put(clavePagina(path), JSON.stringify(pagina), { expirationTtl: GUARDAR_PAGINA_S });
}

/** La landing desde la que se pidió un archivo (cabecera Referer), si es una de aquí. */
function landingDe(referer: string | null, origin: string): string | null {
  if (!referer?.startsWith(`${origin}/`)) return null;
  const path = new URL(referer).pathname;
  return LANDING.test(path) ? path : null;
}

const leer = (path: string, env: Env) =>
  // Si KV falla, la visita sigue por Vendia
  env.PAGINAS.get(clavePagina(path), { type: "json", cacheTtl: COPIA_CERCANA_S }).catch(() => null) as Promise<Pagina | null>;

/** Vuelve a armar una página. Si ya no se puede guardar (despublicada, con prueba A/B…) o falla, la olvida. */
async function renovar(path: string, origin: string, env: Env, anterior: Pagina | null, respaldar = true): Promise<void> {
  try {
    const pagina = await armar(path, origin, env, anterior?.archivosAt);
    if (pagina) return await guardar(path, origin, env, pagina, anterior, respaldar);
  } catch (e) {
    console.error(`Recepción: no se pudo renovar ${path}: ${e instanceof Error ? e.message : String(e)}`);
  }
  await env.PAGINAS.delete(clavePagina(path));
}

const recepcion = {
  async fetch(request: Request, env: Env, ctx: Ctx): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;

    // Aviso de Vendia: se publicó o editó algo de estas landings
    if (url.origin + path === RENOVAR_URL) {
      const { origin, paths } = (await request.json()) as { origin: string; paths: string[] };
      const validos = [...new Set(paths)].filter((p) => LANDING.test(p));
      // Las que pasan del tope se olvidan y las arma la próxima visita
      for (const p of validos.slice(0, MAX_RENOVAR)) await renovar(p, origin, env, await leer(p, env), validos.length === 1);
      await Promise.allSettled(validos.slice(MAX_RENOVAR).map((p) => env.PAGINAS.delete(clavePagina(p))));
      return new Response(null, { status: 204 });
    }

    if (request.method === "GET" && LANDING.test(path) && !request.headers.has("rsc") && !CAMBIAN_LA_PAGINA.some((p) => url.searchParams.has(p))) {
      const guardada = await leer(path, env);
      if (guardada) {
        const edad = Date.now() - guardada.at;
        if (edad > REFRESCAR_MS || (guardada.archivosAt === 0 && edad > REINTENTAR_ARCHIVOS_MS)) ctx.waitUntil(renovar(path, url.origin, env, guardada));
        return responder(guardada);
      }
      // Sin copia: Vendia atiende la visita tal cual (con sus cookies: la prueba A/B le muestra siempre la misma versión)
      const res = await env.VENDIA.fetch(request);
      if (esPagina(res)) {
        const copia = res.clone();
        // …y si la página es igual para todos, se arma aparte una limpia para las siguientes
        ctx.waitUntil(copia.text().then((html) => (html.includes(MARCA) ? renovar(path, url.origin, env, null) : undefined)));
      }
      return res;
    }

    if (request.method === "GET" && path.startsWith("/_next/static/")) {
      const res = await env.VENDIA.fetch(request);
      if (res.status !== 404) return res;
      // Archivo de una versión anterior de Vendia que todavía usa una página guardada: sale del respaldo y la página se
      // renueva. Una visita pide varios a la vez: con uno basta (como máximo una renovación por minuto)
      const desde = landingDe(request.headers.get("referer"), url.origin);
      if (desde && Date.now() - (puestaAlDia.get(desde) ?? 0) > 60_000) {
        puestaAlDia.set(desde, Date.now());
        ctx.waitUntil(leer(desde, env).then((p) => (p?.html.includes(path) ? renovar(desde, url.origin, env, p) : undefined)));
      }
      const { value, metadata } = await env.PAGINAS.getWithMetadata(claveArchivo(path), { type: "stream" });
      const tipo = (metadata as { tipo?: string } | null)?.tipo;
      return value
        ? new Response(value, { headers: { "Content-Type": tipo ?? "application/octet-stream", "Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" } })
        : res;
    }

    if (DE_VENDIA.some((p) => path.startsWith(p))) return env.VENDIA.fetch(request);
    return new Response("Página no encontrada", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  },
};

export default recepcion;
