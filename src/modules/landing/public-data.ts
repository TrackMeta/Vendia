import "server-only";
import { createClient } from "@supabase/supabase-js";
import { unstable_cache } from "next/cache";
import { cache } from "react";
import { env } from "@/lib/env";
import { normalizeContent } from "./defaults";
import { stripContentCosts } from "./public-content";
import type { LandingRenderData, PublicLanding } from "./types";

/**
 * Respaldo por si algo cambió sin limpiar la caché (publicar o editar la limpia al instante).
 * En Cloudflare 1 hora: la caché gratis (KV) permite 1000 escrituras al día.
 */
const LANDING_CACHE_SECONDS = process.env.NEXT_PUBLIC_HOSTING === "cloudflare" ? 3600 : 300;

export function landingCacheTag(storeSlug: string, slug: string) {
  return `landing:${storeSlug}:${slug}`;
}

/** Cliente anónimo (sin cookies): solo puede llamar a get_public_landing. */
function anonClient() {
  return createClient(env.supabaseUrl(), env.supabasePublishableKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function loadPublicLanding(storeSlug: string, slug: string): Promise<PublicLanding | null> {
  const { data, error } = await anonClient().rpc("get_public_landing", { p_store_slug: storeSlug, p_slug: slug });
  if (error) throw new Error(`get_public_landing: ${error.message}`);
  return (data as PublicLanding | null) ?? null;
}

/** Directo de la base (una vez por página): para la copia que guarda el «recepcionista» justo al publicar. */
export const getFreshPublicLanding = cache(loadPublicLanding);

export async function getPublicLanding(storeSlug: string, slug: string): Promise<PublicLanding | null> {
  const cached = unstable_cache(
    () => loadPublicLanding(storeSlug, slug),
    ["public-landing", storeSlug, slug],
    { tags: [landingCacheTag(storeSlug, slug)], revalidate: LANDING_CACHE_SECONDS },
  );
  return cached();
}

export function toRenderData(landing: PublicLanding): LandingRenderData {
  return {
    landingId: landing.landing.id,
    pixelId: landing.meta?.pixel_id ?? null,
    tiktokPixel: landing.tiktok?.pixel_code ?? null,
    productId: landing.product.id,
    storeName: landing.store.name,
    storeSlug: landing.store.slug,
    landingSlug: landing.landing.slug,
    // Sin costos: este contenido llega al navegador
    content: stripContentCosts(normalizeContent(landing.landing.content)),
    whatsapp: landing.store.whatsapp,
    product: {
      name: landing.product.name,
      description: landing.product.description,
      images: landing.product.images.map((i) => i.path),
      variantLabel: landing.product.variant_label ?? null,
      variants: landing.product.variants ?? [],
      price: Number(landing.product.price),
      compare_at_price: landing.product.compare_at_price === null ? null : Number(landing.product.compare_at_price),
    },
    offers: landing.offers.map((o) => ({
      ...o,
      price: Number(o.price),
      compare_at_price: o.compare_at_price === null ? null : Number(o.compare_at_price),
    })),
    shipping: { lima: Number(landing.store.shipping_lima), province: Number(landing.store.shipping_province) },
    advanceAmount: Number(landing.store.advance_amount),
  };
}
