// Arranque de Vendia en Cloudflare: el servidor que arma OpenNext + los relojes (tarea diaria y despertador).
// `.open-next/worker.js` lo genera `npm run cf:build` (esta carpeta no entra en el chequeo de tipos de Next).
// @ts-expect-error: archivo generado al armar
import { default as handler } from "../.open-next/worker.js";

type Env = {
  CRON_SECRET?: string;
  CRON_ACTIVO?: string;
  NEXT_PUBLIC_SITE_URL?: string;
  WORKER_SELF_REFERENCE?: { fetch(request: Request): Promise<Response> };
};
type Ctx = { waitUntil(promise: Promise<unknown>): void };
type Controller = { cron?: string };

/** Reloj de cada minuto (wrangler.jsonc → triggers.crons). */
const WAKE_CRON = "* * * * *";
/** Ruta que carga la misma página que las landings sin ser ninguna tienda («_» no es un enlace de tienda válido). */
const WAKE_PATH = "/p/_/despertar";

const worker = {
  fetch: handler.fetch,

  async scheduled(controller: Controller, env: Env, ctx: Ctx) {
    const base = env.NEXT_PUBLIC_SITE_URL || "http://localhost";

    /**
     * Despertador: Cloudflare apaga Vendia tras un rato sin visitas y la primera visita esperaba ~1 s.
     * Cada minuto se visita la página de las landings por el enlace a sí mismo (WORKER_SELF_REFERENCE),
     * que corre en el mismo lugar que las visitas reales (placement junto a Supabase): así está despierta.
     * No cuenta como visita (las visitas y el pixel se registran desde el navegador).
     */
    if (controller.cron === WAKE_CRON) {
      if (!env.WORKER_SELF_REFERENCE) return;
      ctx.waitUntil(
        env.WORKER_SELF_REFERENCE.fetch(new Request(new URL(WAKE_PATH, base), { headers: { "user-agent": "Vendia-despertador" } }))
          .then((res) => res.arrayBuffer())
          .catch(() => undefined),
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
