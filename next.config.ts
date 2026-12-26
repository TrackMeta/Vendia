import type { NextConfig } from "next";

const supabaseHost = process.env.NEXT_PUBLIC_SUPABASE_URL
  ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname
  : undefined;

// Dónde corre Vendia (ver src/lib/hosting.ts): Vercel marca su armado con VERCEL=1 y el de Cloudflare (OpenNext) con NEXT_PRIVATE_STANDALONE=true
const hosting = process.env.VERCEL ? "vercel" : process.env.NEXT_PRIVATE_STANDALONE === "true" ? "cloudflare" : "local";

const nextConfig: NextConfig = {
  env: {
    NEXT_PUBLIC_HOSTING: hosting,
    // Dirección de las landings (src/lib/hosting.ts): en Cloudflare, el «recepcionista» (cloudflare/recepcion)
    NEXT_PUBLIC_LANDINGS_URL: process.env.NEXT_PUBLIC_LANDINGS_URL ?? (hosting === "cloudflare" ? "https://tienda.nodoapp.workers.dev" : ""),
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  images: {
    remotePatterns: supabaseHost
      ? [{ protocol: "https", hostname: supabaseHost, pathname: "/storage/v1/object/public/**" }]
      : [],
  },
  // Archivos que casi no cambian: el navegador y la CDN los guardan (las landings cargan más rápido)
  // Secciones que se quitaron: los enlaces viejos (avisos, favoritos) llevan a un lugar útil
  async redirects() {
    return [
      { source: "/dashboard/integraciones", destination: "/dashboard/configuracion", permanent: false },
      // Algunos navegadores piden /favicon.ico por su cuenta: la «V» sin fondo
      { source: "/favicon.ico", destination: "/icons/favicon-48.png", permanent: false },
    ];
  },
  async headers() {
    return [
      { source: "/ubigeo-pe.json", headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }] },
      { source: "/couriers/:file*", headers: [{ key: "Cache-Control", value: "public, max-age=86400" }] },
      // El panel no se puede mostrar dentro de otra página (evita clics engañosos)
      ...["/dashboard/:path*", "/admin/:path*", "/login", "/registro", "/recuperar", "/nueva-clave", "/onboarding"].map((source) => ({
        source,
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
        ],
      })),
      { source: "/:path*", headers: [{ key: "X-Content-Type-Options", value: "nosniff" }, { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" }] },
    ];
  },
  experimental: {
    // Volver a una sección vista hace menos de 30 s es instantáneo (no vuelve al servidor).
    // Los datos nunca tienen más de 30 s, y cualquier cambio que hagas (revalidatePath) limpia esta memoria.
    staleTimes: { dynamic: 30, static: 30 },
    // El panel y las landings tienen bases separadas: la página «no existe» general va aparte
    globalNotFound: true,
    serverActions: {
      // Las imágenes se suben directo a Supabase Storage desde el navegador;
      // las Server Actions solo reciben JSON.
      bodySizeLimit: "2mb",
    },
  },
};

export default nextConfig;
