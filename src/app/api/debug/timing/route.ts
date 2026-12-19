import { NextResponse, type NextRequest } from "next/server";
import { safeEqual } from "@/lib/crypto";
import { getPublicLanding } from "@/modules/landing/public-data";

/**
 * TEMPORAL (medir la velocidad de las landings en Cloudflare). Solo con la clave CRON_SECRET.
 * Mide por separado: la caché de la landing, la base de Supabase directa, la base D1 de la caché,
 * KV y la página completa armada por el propio servidor (sin la red del visitante).
 */
export async function GET(request: NextRequest) {
  const expected = process.env.CRON_SECRET;
  if (!expected || !safeEqual(request.headers.get("authorization") ?? "", `Bearer ${expected}`)) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
  const store = request.nextUrl.searchParams.get("store") ?? "demo-1";
  const slug = request.nextUrl.searchParams.get("slug") ?? "dermachem";
  const ms = async (fn: () => Promise<unknown>) => {
    const t = performance.now();
    try {
      await fn();
      return Math.round(performance.now() - t);
    } catch (e) {
      return `error: ${e instanceof Error ? e.message : String(e)}`;
    }
  };
  const out: Record<string, unknown> = {};

  out.cache_landing_1 = await ms(() => getPublicLanding(store, slug));
  out.cache_landing_2 = await ms(() => getPublicLanding(store, slug));
  out.supabase_directo = await ms(async () => {
    const r = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/rpc/get_public_landing`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
        Authorization: `Bearer ${process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!}`,
      },
      body: JSON.stringify({ p_store_slug: store, p_slug: slug }),
      cache: "no-store",
    });
    await r.text();
  });

  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const { env, cf } = getCloudflareContext();
    const e = env as unknown as Record<string, { prepare?: (q: string) => { first: () => Promise<unknown> }; get?: (k: string) => Promise<unknown>; fetch?: (r: Request) => Promise<Response> }>;
    out.servidor_en = (cf as { colo?: string } | undefined)?.colo ?? null;
    out.d1_consulta = await ms(() => e.NEXT_TAG_CACHE_D1.prepare!("select 1").first());
    out.d1_consulta_2 = await ms(() => e.NEXT_TAG_CACHE_D1.prepare!("select 1").first());
    out.kv_lectura = await ms(() => e.NEXT_INC_CACHE_KV.get!("no-existe"));
    out.pagina_completa = await ms(async () => {
      const r = await e.WORKER_SELF_REFERENCE.fetch!(new Request(`${process.env.NEXT_PUBLIC_SITE_URL}/p/${store}/${slug}`));
      await r.text();
    });
  } catch (err) {
    out.cloudflare = `no disponible: ${err instanceof Error ? err.message : String(err)}`;
  }
  return NextResponse.json(out, { headers: { "Cache-Control": "no-store" } });
}
