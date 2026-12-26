import { describe, expect, it, vi } from "vitest";
import recepcion, { type Env } from "../../cloudflare/recepcion/index";

const LANDING = "https://tienda.nodoapp.workers.dev/p/demo-1/dermachem";
const html = (body = "<html>landing</html>", init: ResponseInit = {}) =>
  new Response(body, { headers: { "content-type": "text/html; charset=utf-8" }, ...init });

function montar(respuesta: () => Response = () => html()) {
  const kv = new Map<string, string>();
  const vendia = vi.fn<(req: Request) => Promise<Response>>(async () => respuesta());
  const pendientes: Promise<unknown>[] = [];
  const env: Env = {
    VENDIA: { fetch: vendia },
    PAGINAS: { get: async (k) => JSON.parse(kv.get(k) ?? "null"), put: async (k, v) => void kv.set(k, v) },
  };
  const visitar = async (url: string, init?: RequestInit) => {
    const res = await recepcion.fetch(new Request(url, init), env, { waitUntil: (p) => void pendientes.push(p) });
    await Promise.all(pendientes);
    return res;
  };
  return { kv, vendia, env, visitar };
}

describe("recepcionista de landings (prueba)", () => {
  it("la segunda visita sale de lo guardado, aunque traiga datos del anuncio", async () => {
    const { vendia, visitar } = montar();
    expect((await visitar(LANDING)).headers.get("x-recepcion")).toBe("vendia");
    const segunda = await visitar(`${LANDING}?utm_source=fb&fbclid=123`);
    expect(segunda.headers.get("x-recepcion")).toBe("guardada");
    expect(await segunda.text()).toBe("<html>landing</html>");
    expect(vendia).toHaveBeenCalledTimes(1);
  });

  it("no guarda la dirección del anuncio dentro de la página", async () => {
    const { vendia, visitar } = montar();
    await visitar(`${LANDING}?fbclid=secreto`);
    expect(vendia.mock.calls[0][0].url).toBe(LANDING);
  });

  it("ángulos, variantes y otras landings van siempre a Vendia", async () => {
    const { kv, vendia, visitar } = montar();
    for (const u of [`${LANDING}?a=acne`, `${LANDING}?vab=1`, LANDING.replace("dermachem", "otra")]) await visitar(u);
    expect(vendia).toHaveBeenCalledTimes(3);
    expect(kv.size).toBe(0);
  });

  it("no guarda errores ni páginas con cookies", async () => {
    for (const r of [() => html("mal", { status: 500 }), () => html("x", { headers: { "content-type": "text/html", "set-cookie": "a=1" } })]) {
      const { kv, visitar } = montar(r);
      await visitar(LANDING);
      expect(kv.size).toBe(0);
    }
  });

  it("una página vieja se entrega al instante y se renueva por detrás", async () => {
    const { kv, visitar } = montar(() => html("nueva"));
    kv.set("recepcion//p/demo-1/dermachem", JSON.stringify({ html: "vieja", link: null, at: 0 }));
    expect(await (await visitar(LANDING)).text()).toBe("vieja");
    expect(await (await visitar(LANDING)).text()).toBe("nueva");
  });

  it("si KV falla, atiende Vendia", async () => {
    const { env, visitar } = montar();
    env.PAGINAS.get = async () => Promise.reject(new Error("KV"));
    expect((await visitar(LANDING)).status).toBe(200);
  });

  it("los pedidos pasan completos a Vendia y el panel no se abre por aquí", async () => {
    const { vendia, visitar } = montar();
    await visitar("https://tienda.nodoapp.workers.dev/api/orders", { method: "POST", body: '{"a":1}' });
    expect(await vendia.mock.calls[0][0].text()).toBe('{"a":1}');
    expect((await visitar("https://tienda.nodoapp.workers.dev/dashboard")).status).toBe(404);
    expect(vendia).toHaveBeenCalledTimes(1);
  });
});
