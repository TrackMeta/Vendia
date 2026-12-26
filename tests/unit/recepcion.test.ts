import { describe, expect, it, vi } from "vitest";
import recepcion, { CAMBIAN_LA_PAGINA, type Env, MARCA, PEDIR_FRESCA, RENOVAR_URL } from "../../cloudflare/recepcion/recepcion";
import { angleKeyFromQuery } from "@/modules/landing/angles";

const T = "https://tienda.nodoapp.workers.dev";
const LANDING = `${T}/p/demo-1/dermachem`;
const CLAVE = "recepcion/pagina/p/demo-1/dermachem";
const HORA = 60 * 60_000;
const pagina = (texto = "landing", js = "v1") =>
  `<head><meta ${MARCA} content="si"><link href="/_next/static/chunks/${js}.css"></head>${texto}<script src="/_next/static/chunks/${js}.js"></script>`;
const html = (body: string, init: ResponseInit = {}) => new Response(body, { headers: { "content-type": "text/html; charset=utf-8" }, ...init });

/** Vendia de mentira: `estado.html` es la página publicada y `estado.archivos` lo que existe en su versión actual. */
function montar() {
  const estado = { responder: () => html(pagina()), archivos: new Set(["v1"]) };
  const kv = new Map<string, { valor: string | ArrayBuffer; metadata?: unknown }>();
  const vendia = vi.fn<(req: Request) => Promise<Response>>(async (req) => {
    const archivo = /\/_next\/static\/chunks\/(\w+)\.(js|css)$/.exec(req.url);
    if (!archivo) return estado.responder();
    return estado.archivos.has(archivo[1]) ? new Response(`archivo ${archivo[1]}`, { headers: { "content-type": "text/javascript" } }) : new Response("no", { status: 404 });
  });
  const env: Env = {
    VENDIA: { fetch: vendia },
    PAGINAS: {
      get: async (k) => JSON.parse((kv.get(k)?.valor as string) ?? "null"),
      getWithMetadata: async (k) => {
        const e = kv.get(k);
        return { value: e ? new Response(e.valor).body : null, metadata: e?.metadata ?? null };
      },
      put: async (k, valor, o) => void kv.set(k, { valor, metadata: o.metadata }),
      delete: async (k) => void kv.delete(k),
    },
  };
  const visitar = async (url: string, init?: RequestInit) => {
    const pendientes: Promise<unknown>[] = [];
    const res = await recepcion.fetch(new Request(url, init), env, { waitUntil: (p) => void pendientes.push(p) });
    await Promise.all(pendientes);
    return res;
  };
  const avisar = (...paths: string[]) => visitar(RENOVAR_URL, { method: "POST", body: JSON.stringify({ origin: T, paths }) });
  const envejecer = (ms: number, extra = {}) => {
    const p = JSON.parse(kv.get(CLAVE)!.valor as string);
    kv.set(CLAVE, { valor: JSON.stringify({ ...p, at: p.at - ms, ...extra }) });
  };
  const paginasPedidas = () => vendia.mock.calls.filter(([r]) => r.url.includes("/p/")).length;
  return { estado, kv, vendia, env, visitar, avisar, envejecer, paginasPedidas };
}

describe("recepcionista: visitas", () => {
  it("desde la segunda visita sale de la copia, aunque traiga datos del anuncio", async () => {
    const { visitar, paginasPedidas } = montar();
    expect((await visitar(LANDING)).headers.get("x-recepcion")).toBeNull();
    const antes = paginasPedidas();
    const segunda = await visitar(`${LANDING}?utm_source=fb&fbclid=123`);
    expect(segunda.headers.get("x-recepcion")).toBe("guardada");
    expect(await segunda.text()).toBe(pagina());
    expect(paginasPedidas()).toBe(antes);
  });

  it("la copia se arma limpia y con datos frescos: nada de la visita queda guardado", async () => {
    const { vendia, visitar } = montar();
    await visitar(`${LANDING}?fbclid=secreto`, { headers: { cookie: "a=1" } });
    const copia = vendia.mock.calls[1][0];
    expect(copia.url).toBe(LANDING);
    expect(copia.headers.get("cookie")).toBeNull();
    expect(copia.headers.has(PEDIR_FRESCA)).toBe(true);
  });

  it("con prueba A/B o de precio (sin marca) Vendia atiende siempre, una vez y con las cookies del cliente", async () => {
    const { estado, kv, vendia, visitar } = montar();
    estado.responder = () => html("<html>prueba</html>");
    await visitar(LANDING, { headers: { cookie: "vd_pt_1=A" } });
    await visitar(LANDING, { headers: { cookie: "vd_pt_1=A" } });
    expect(vendia).toHaveBeenCalledTimes(2);
    expect(vendia.mock.calls[1][0].headers.get("cookie")).toBe("vd_pt_1=A");
    expect(kv.size).toBe(0);
  });

  it("los links con ángulo o variante van a Vendia (y la lista cubre los parámetros de ángulos)", async () => {
    const { kv, visitar } = montar();
    for (const p of CAMBIAN_LA_PAGINA) await visitar(`${LANDING}?${p}=x`);
    expect(kv.size).toBe(0);
    for (const p of ["a", "angulo"]) expect(angleKeyFromQuery({ [p]: "x" })).toBe("x");
  });

  it("no guarda errores, redirecciones ni páginas con cookies", async () => {
    const malas = [
      () => html(pagina(), { status: 500 }),
      () => new Response(null, { status: 307, headers: { location: "/p/demo-1/b" } }),
      () => html(pagina(), { headers: { "content-type": "text/html", "set-cookie": "a=1" } }),
    ];
    for (const mala of malas) {
      const { estado, kv, visitar } = montar();
      estado.responder = mala;
      await visitar(LANDING);
      expect(kv.size).toBe(0);
    }
  });

  it("si KV falla, atiende Vendia", async () => {
    const { env, visitar } = montar();
    env.PAGINAS.get = async () => Promise.reject(new Error("KV"));
    expect((await visitar(LANDING)).status).toBe(200);
  });

  it("los pedidos pasan completos a Vendia y el panel no se abre por aquí", async () => {
    const { vendia, visitar } = montar();
    await visitar(`${T}/api/orders`, { method: "POST", body: '{"a":1}' });
    expect(await vendia.mock.calls[0][0].text()).toBe('{"a":1}');
    for (const p of ["/dashboard", "/login", "/"]) expect((await visitar(T + p)).status).toBe(404);
    expect(vendia).toHaveBeenCalledTimes(1);
  });
});

describe("recepcionista: cambios", () => {
  it("al publicar, la copia se renueva sin esperar una visita", async () => {
    const { estado, visitar, avisar } = montar();
    await visitar(LANDING);
    estado.responder = () => html(pagina("precio nuevo"));
    expect((await avisar("/p/demo-1/dermachem")).status).toBe(204);
    expect(await (await visitar(LANDING)).text()).toContain("precio nuevo");
  });

  it("al despublicar o empezar una prueba A/B, la copia se olvida", async () => {
    for (const nueva of [() => html("no existe", { status: 404 }), () => html("<html>prueba</html>")]) {
      const { estado, kv, visitar, avisar } = montar();
      await visitar(LANDING);
      estado.responder = nueva;
      await avisar("/p/demo-1/dermachem");
      expect(kv.has(CLAVE)).toBe(false);
    }
  });

  it("si al avisar no se puede guardar la nueva, no deja la vieja (un precio viejo es peor que esperar)", async () => {
    const { kv, env, visitar, avisar } = montar();
    await visitar(LANDING);
    env.PAGINAS.put = async () => Promise.reject(new Error("límite de KV"));
    await avisar("/p/demo-1/dermachem");
    expect(kv.has(CLAVE)).toBe(false);
  });

  it("nadie puede avisar desde internet", async () => {
    const { vendia, visitar } = montar();
    expect((await visitar(`${T}/renovar`, { method: "POST", body: "{}" })).status).toBe(404);
    expect(vendia).not.toHaveBeenCalled();
  });

  it("avisar por muchas landings respeta el tope de pedidos de Cloudflare", async () => {
    const { vendia, avisar } = montar();
    await avisar(...Array.from({ length: 40 }, (_, i) => `/p/demo-1/l${i}`));
    expect(vendia.mock.calls.length).toBeLessThanOrEqual(10);
  });

  it("una copia de más de una hora se entrega al instante y se renueva por detrás", async () => {
    const { estado, visitar, envejecer } = montar();
    await visitar(LANDING);
    estado.responder = () => html(pagina("nueva"));
    envejecer(2 * HORA);
    expect(await (await visitar(LANDING)).text()).toContain("landing");
    expect(await (await visitar(LANDING)).text()).toContain("nueva");
  });
});

describe("recepcionista: versiones nuevas de Vendia", () => {
  it("los archivos de la versión anterior salen del respaldo y la copia se pone al día", async () => {
    const { estado, visitar, paginasPedidas } = montar();
    await visitar(LANDING);
    estado.archivos = new Set(["v2"]);
    estado.responder = () => html(pagina("landing", "v2"));
    const js = await visitar(`${T}/_next/static/chunks/v1.js`);
    expect([js.status, js.headers.get("content-type"), await js.text()]).toEqual([200, "text/javascript", "archivo v1"]);
    expect(await (await visitar(LANDING)).text()).toContain("v1.js");
    // Cualquier archivo que falte basta para renovarla, aunque el CSS no haya cambiado; varios a la vez, una sola vez
    const pedidas = paginasPedidas();
    for (const f of ["v1.js", "v1.css"]) await visitar(`${T}/_next/static/chunks/${f}`, { headers: { referer: `${LANDING}?fbclid=1` } });
    expect(paginasPedidas()).toBe(pedidas + 1);
    expect(await (await visitar(LANDING)).text()).toContain("v2.js");
  });

  it("si falló el respaldo de archivos, se reintenta en otra visita", async () => {
    const { estado, kv, visitar, envejecer } = montar();
    estado.archivos.clear();
    await visitar(LANDING);
    estado.archivos.add("v1");
    envejecer(6 * 60_000);
    await visitar(LANDING);
    expect(kv.has("recepcion/archivo/_next/static/chunks/v1.js")).toBe(true);
  });
});
