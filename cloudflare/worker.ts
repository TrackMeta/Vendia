// Arranque de Vendia en Cloudflare: el servidor que arma OpenNext + la tarea diaria.
// `.open-next/worker.js` lo genera `npm run cf:build` (esta carpeta no entra en el chequeo de tipos de Next).
// @ts-expect-error: archivo generado al armar
import { default as handler } from "../.open-next/worker.js";

type Env = { CRON_SECRET?: string; CRON_ACTIVO?: string; NEXT_PUBLIC_SITE_URL?: string };
type Ctx = { waitUntil(promise: Promise<unknown>): void };

const worker = {
  fetch: handler.fetch,

  /**
   * Tarea diaria (wrangler.jsonc → triggers.crons): llama a /api/cron/daily con la clave CRON_SECRET,
   * igual que hacía Vercel. Apagada mientras CRON_ACTIVO no sea «si», para que no corra dos veces.
   */
  async scheduled(_controller: unknown, env: Env, ctx: Ctx) {
    if (env.CRON_ACTIVO !== "si" || !env.CRON_SECRET) return;
    const base = env.NEXT_PUBLIC_SITE_URL || "http://localhost";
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
