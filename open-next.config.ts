// Configuración de OpenNext para Cloudflare (solo se usa al armar con `npm run cf:build`; Vercel la ignora).
import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import kvIncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/kv-incremental-cache";
import { withRegionalCache } from "@opennextjs/cloudflare/overrides/incremental-cache/regional-cache";
import memoryQueue from "@opennextjs/cloudflare/overrides/queue/memory-queue";
import kvNextTagCache from "@opennextjs/cloudflare/overrides/tag-cache/kv-next-tag-cache";
import { softTagFilter, withFilter } from "@opennextjs/cloudflare/overrides/tag-cache/tag-cache-filter";

export default defineCloudflareConfig({
  // Datos de las landings: en KV (gratis, sin tarjeta), con una copia corta en cada ciudad para leer menos KV
  incrementalCache: withRegionalCache(kvIncrementalCache, { mode: "short-lived" }),
  // Qué se limpió al publicar una landing o cambiar un producto: también en KV (~4 ms por visita).
  // Antes estaba en D1, que quedó en Estados Unidos y sumaba ~150 ms a cada visita (medido el 2026-12-18).
  // KV tarda hasta ~1 minuto en mostrar un cambio publicado en todas las ciudades.
  // Sin las etiquetas internas de revalidatePath (_N_T_): Vendia no guarda páginas en caché, solo datos con etiqueta.
  tagCache: withFilter({ tagCache: kvNextTagCache, filterFn: softTagFilter }),
  queue: memoryQueue,
});
