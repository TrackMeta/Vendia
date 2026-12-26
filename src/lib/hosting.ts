/** Dónde corre Vendia: «vercel», «cloudflare» o «local». Lo fija next.config.ts al armar. */
export const HOSTING = process.env.NEXT_PUBLIC_HOSTING ?? "local";

/**
 * Dominios propios de las tiendas: en Cloudflare hace falta que Vendia tenga su propio dominio
 * (Cloudflare for SaaS), así que mientras use la dirección gratis *.workers.dev la sección se oculta.
 */
export const customDomainsAvailable = HOSTING !== "cloudflare";

/**
 * Dirección pública de las landings. En Cloudflare las entrega el «recepcionista» (cloudflare/recepcion),
 * más rápido que Vendia tras una pausa. Vacía = la misma dirección del panel (Vercel, local).
 * Los links antiguos con la dirección del panel siguen funcionando.
 */
export const LANDINGS_URL = (process.env.NEXT_PUBLIC_LANDINGS_URL ?? "").replace(/\/+$/, "");
