import { unstable_cache } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import { safeEqual } from "@/lib/crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPublicLanding } from "@/modules/landing/public-data";

/** Máximo de landings que se mantienen frescas (la caché gratis de Cloudflare permite ~100 000 lecturas al día). */
const MAX_LANDINGS = 30;

/** Landings publicadas, las más recientes primero (se vuelve a preguntar a Supabase cada 10 minutos, no cada minuto). */
const publishedLandings = unstable_cache(
  async () => {
    const { data } = await createAdminClient()
      .from("landing_pages")
      .select("slug, stores!inner(slug)")
      .eq("status", "published")
      .order("published_at", { ascending: false })
      .limit(MAX_LANDINGS);
    return (data ?? []).map((l) => ({ store: (l.stores as unknown as { slug: string }).slug, slug: l.slug as string }));
  },
  ["despertador-landings"],
  { revalidate: 600 },
);

/**
 * Despertador (reloj de cada minuto en Cloudflare, ver cloudflare/worker.ts). Llega por internet,
 * por la misma puerta que los clientes, así corre donde corren sus visitas: mantiene despierto
 * el servidor y fresca la caché de cada landing publicada. No cuenta como visita.
 */
export async function GET(request: NextRequest) {
  const expected = process.env.CRON_SECRET;
  if (!expected || !safeEqual(request.headers.get("authorization") ?? "", `Bearer ${expected}`)) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
  const started = Date.now();
  const landings = await publishedLandings();
  await Promise.allSettled(landings.map((l) => getPublicLanding(l.store, l.slug)));
  return NextResponse.json({ landings: landings.length, ms: Date.now() - started }, { headers: { "Cache-Control": "no-store" } });
}
