// Configuración de OpenNext para Cloudflare (solo se usa al armar con `npm run cf:build`; Vercel la ignora).
import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import kvIncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/kv-incremental-cache";
import { withRegionalCache } from "@opennextjs/cloudflare/overrides/incremental-cache/regional-cache";
import memoryQueue from "@opennextjs/cloudflare/overrides/queue/memory-queue";
import d1NextTagCache from "@opennextjs/cloudflare/overrides/tag-cache/d1-next-tag-cache";

export default defineCloudflareConfig({
  // Datos de las landings: en KV (gratis, sin tarjeta), con una copia corta en cada ciudad para leer menos KV
  incrementalCache: withRegionalCache(kvIncrementalCache, { mode: "short-lived" }),
  // Al publicar una landing o cambiar un producto se anota aquí (D1 es consistente: el cambio se ve al instante)
  tagCache: d1NextTagCache,
  queue: memoryQueue,
});
