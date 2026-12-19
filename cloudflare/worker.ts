// Arranque de Vendia en Cloudflare: el servidor que arma OpenNext + los relojes (tarea diaria y despertador).
// `.open-next/worker.js` lo genera `npm run cf:build` (esta carpeta no entra en el chequeo de tipos de Next).
// @ts-expect-error: archivo generado al armar
import { default as handler } from "../.open-next/worker.js";

type Env = {
  CRON_SECRET?: string;
  CRON_ACTIVO?: string;
  NEXT_PUBLIC_SITE_URL?: string;
};
type Ctx = { waitUntil(promise: Promise<unknown>): void };
type Controller = { cron?: string };

/** Reloj de cada minuto (wrangler.jsonc → triggers.crons). */
const WAKE_CRON = "* * * * *";
/** Ruta que mantiene frescas las landings publicadas (src/app/api/cron/despertar/route.ts). */
const WAKE_PATH = "/api/cron/despertar";

const worker = {
  fetch: handler.fetch,

  async scheduled(controller: Controller, env: Env, ctx: Ctx) {
    const base = env.NEXT_PUBLIC_SITE_URL || "http://localhost";

    /**
     * Despertador: Cloudflare apaga Vendia tras un rato sin visitas y la primera visita esperaba ~1 s.
     * Cada minuto se llama a /api/cron/despertar POR INTERNET (fetch normal, no el enlace interno):
     * así entra por la misma puerta que los clientes y corre donde corren sus visitas (placement).
     * Medido el 2026-12-18: por el enlace interno (WORKER_SELF_REFERENCE) no servía.
     */
    if (controller.cron === WAKE_CRON) {
      if (!env.CRON_SECRET || !env.NEXT_PUBLIC_SITE_URL) return;
      ctx.waitUntil(
        fetch(new URL(WAKE_PATH, base), { headers: { authorization: `Bearer ${env.CRON_SECRET}`, "user-agent": "Vendia-despertador" } })
          .then(async (res) => {
            if (!res.ok) console.error(`Despertador: respondió ${res.status} ${(await res.text().catch(() => "")).slice(0, 200)}`);
            else await res.arrayBuffer();
          })
          .catch((e) => console.error(`Despertador: no se pudo llamar (${e instanceof Error ? e.message : String(e)})`)),
      );
      return;
    }

    /**
     * Tarea diaria: llama a /api/cron/daily con la clave CRON_SECRET, igual que hacía Vercel.
     * Apagada mientras CRON_ACTIVO no sea «si», para que no corra dos veces.
     */
    if (env.CRON_ACTIVO !== "si" || !env.CRON_SECRET) return;
    const request = new Request(new URL("/api/cron/daily", base), {
      headers: { authorization: `Bearer ${env.CRON_SECRET}` },
    });
    ctx.waitUntil(
      Promise.resolve(handler.fetch(request, env, ctx)).then(async (res: Response) => {
        if (!res.ok) console.error(`Tarea diaria: respondió ${res.status} ${await res.text().catch(() => "")}`);
      }),
    );
  },
};

export default worker;
