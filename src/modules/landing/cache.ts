import "server-only";
import { revalidateTag } from "next/cache";
import { after } from "next/server";
import { HOSTING, LANDINGS_URL } from "@/lib/hosting";
import { createClient } from "@/lib/supabase/server";
import { landingCacheTag } from "./public-data";

/**
 * Refresca estas landings en todos lados: la caché de datos de Vendia y, en Cloudflare,
 * la página ya armada que guarda el «recepcionista» (cloudflare/recepcion).
 */
export function refreshLandings(storeSlug: string, slugs: string[]) {
  const unique = [...new Set(slugs)];
  for (const slug of unique) revalidateTag(landingCacheTag(storeSlug, slug), { expire: 0 });
  if (HOSTING !== "cloudflare" || !LANDINGS_URL || !unique.length) return;
  // Después de responder: guardar en el panel no espera a que se renueven las páginas
  after(async () => {
    try {
      const { getCloudflareContext } = await import("@opennextjs/cloudflare");
      const { TIENDA } = getCloudflareContext().env as unknown as { TIENDA?: { fetch(request: Request): Promise<Response> } };
      const res = await TIENDA?.fetch(
        new Request("https://recepcion.interno/renovar", {
          method: "POST",
          body: JSON.stringify({ origin: LANDINGS_URL, paths: unique.map((slug) => `/p/${storeSlug}/${slug}`) }),
        }),
      );
      if (!res?.ok) console.error(`Recepción: no se pudo avisar (${res?.status ?? "sin enlace TIENDA"})`);
    } catch (e) {
      console.error("Recepción: no se pudo avisar", e);
    }
  });
}

/**
 * Refresca la caché pública de todas las landings (publicadas o no) que venden este producto.
 * La landing pública incluye precio, estado, fotos, variantes y ofertas del producto.
 */
export async function revalidateProductLandings(storeId: string, storeSlug: string, productId: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("landing_pages").select("slug").eq("store_id", storeId).eq("product_id", productId);
  refreshLandings(storeSlug, (data ?? []).map((l) => l.slug));
}
