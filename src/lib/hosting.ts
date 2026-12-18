/** Dónde corre Vendia: «vercel», «cloudflare» o «local». Lo fija next.config.ts al armar. */
export const HOSTING = process.env.NEXT_PUBLIC_HOSTING ?? "local";

/**
 * Dominios propios de las tiendas: en Cloudflare hace falta que Vendia tenga su propio dominio
 * (Cloudflare for SaaS), así que mientras use la dirección gratis *.workers.dev la sección se oculta.
 */
export const customDomainsAvailable = HOSTING !== "cloudflare";
