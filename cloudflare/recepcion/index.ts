// PRUEBA: «recepcionista» de las landings. Un programa chiquito que entrega la página ya armada,
// para que la primera visita tras una pausa no espere a que se prenda Vendia (11 MB).
// Sin dependencias a propósito: su peso es justo lo que se quiere medir.

type Fetcher = { fetch(request: Request): Promise<Response> };
type Pagina = { html: string; link: string | null; at: number };
type Kv = {
  get(key: string, options: { type: "json"; cacheTtl: number }): Promise<unknown>;
  put(key: string, value: string, options: { expirationTtl: number }): Promise<void>;
};
export type Env = { VENDIA: Fetcher; PAGINAS: Kv };
type Ctx = { waitUntil(promise: Promise<unknown>): void };

/** Solo estas landings (sin prueba A/B ni de precio: esas cambian según el visitante). */
const LANDINGS = new Set(["/p/demo-1/dermachem"]);
/** Parámetros que cambian lo que se ve: esas visitas van a Vendia. Los de anuncios (utm_*, fbclid…) no cambian nada. */
const CAMBIAN_LA_PAGINA = ["a", "angulo", "vab", "_rsc"];
/** Lo que la landing necesita de Vendia. El panel no se abre por esta dirección. */
const DE_VENDIA = ["/_next/", "/api/", "/p/", "/icons/", "/brands/", "/ubigeo-pe.json"];

const REFRESCAR_MS = 10 * 60_000;
const GUARDAR_S = 24 * 60 * 60;
const COPIA_CERCANA_S = 60 * 60;

const clave = (path: string) => `recepcion/${path}`;

/** Pide la página a Vendia y la guarda. Solo páginas buenas y sin cookies (iguales para todos). */
async function armar(path: string, origin: string, env: Env): Promise<{ res: Response; guardar: Promise<void> | null }> {
  const res = await env.VENDIA.fetch(new Request(origin + path));
  const html = res.headers.get("content-type")?.includes("text/html");
  if (res.status !== 200 || !html || res.headers.has("set-cookie")) return { res, guardar: null };
  const pagina: Pagina = { html: await res.text(), link: res.headers.get("link"), at: Date.now() };
  return {
    res: responder(pagina, "vendia"),
    guardar: env.PAGINAS.put(clave(path), JSON.stringify(pagina), { expirationTtl: GUARDAR_S }),
  };
}

function responder(pagina: Pagina, desde: "guardada" | "vendia"): Response {
  const headers = new Headers({
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "private, no-cache, no-store, max-age=0, must-revalidate",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "X-Recepcion": desde,
  });
  if (pagina.link) headers.set("Link", pagina.link);
  return new Response(pagina.html, { headers });
}

const recepcion = {
  async fetch(request: Request, env: Env, ctx: Ctx): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;

    const guardable =
      request.method === "GET" && LANDINGS.has(path) && !request.headers.has("rsc") && !CAMBIAN_LA_PAGINA.some((p) => url.searchParams.has(p));
    if (guardable) {
      // Si KV falla, la visita sigue por Vendia
      const pagina = (await env.PAGINAS.get(clave(path), { type: "json", cacheTtl: COPIA_CERCANA_S }).catch(() => null)) as Pagina | null;
      const refrescar = async () => {
        const nueva = await armar(path, url.origin, env);
        await nueva.guardar;
      };
      if (pagina) {
        if (Date.now() - pagina.at > REFRESCAR_MS) ctx.waitUntil(refrescar().catch(() => undefined));
        return responder(pagina, "guardada");
      }
      const { res, guardar } = await armar(path, url.origin, env);
      if (guardar) ctx.waitUntil(guardar.catch(() => undefined));
      return res;
    }

    if (DE_VENDIA.some((p) => path.startsWith(p))) return env.VENDIA.fetch(request);
    return new Response("Página no encontrada", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  },
};

export default recepcion;
