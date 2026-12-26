import fs from "node:fs";
import type { NextConfig } from "next";
import { browserProtectionHeaders, WORKER_CSP } from "./lib/security/csp";

// 25/12: the build's tracing step opens every built file at the same moment; with 1,200+ routes Windows refused it
// («EMFILE: too many open files», three builds of four). There, whole-file reads wait their turn, 256 at a time.
function limitOpenFiles(max: number) {
  const api = fs.promises as { readFile: (...a: unknown[]) => Promise<unknown>; readFileLimited?: boolean };
  if (api.readFileLimited) return;
  api.readFileLimited = true;
  const read = api.readFile.bind(fs.promises), queue: (() => void)[] = [];
  let open = 0;
  api.readFile = async (...a) => {
    if (open >= max) await new Promise<void>((go) => queue.push(go)); // the place is handed over: `open` stays the same
    else open++;
    try { return await read(...a); } finally { const next = queue.shift(); if (next) next(); else open--; }
  };
}
if (process.platform === "win32" && process.env.NODE_ENV === "production") limitOpenFiles(256);

const nextConfig: NextConfig = {
  poweredByHeader: false, // final test 15/11 (Z10): do not tell visitors which server software runs the site
  // Standalone output bundles node_modules into .next/standalone,
  // required for Hostinger and other non-Vercel Node.js hosts.
  output: "standalone",
  // the e2e copy builds into its own folder (NEXT_DIST_DIR=.next-e2e) so the owner's local copy (.next) keeps running (6/12).
  // Not set on Vercel / start-local = the usual .next.
  distDir: process.env.NEXT_DIST_DIR || ".next",

  // Hostinger keeps another package-lock.json above the checked-out build
  // directory. Pin tracing to this app so standalone/server.js is emitted in
  // this project's .next/standalone directory instead of a parent workspace.
  outputFileTracingRoot: process.cwd(),

  // Prisma needs to remain as a server external package in standalone mode
  // so the generated client can find the correct engine binary at runtime.
  serverExternalPackages: ["@node-rs/argon2", "@prisma/client", "pdfjs-dist"],

  // Allow production build to complete even if TypeScript/ESLint errors exist.
  // WHY: Hostinger build must not fail due to warnings in non-critical paths and to save memory.
  typescript: {
    ignoreBuildErrors: true,
  },


  // Limit build workers and memory footprint to bypass Hostinger's memory/process limits.
  // Disables the webpack build worker to run the compilation in the main process under memory limits.
  experimental: {
    webpackBuildWorker: false,
    webpackMemoryOptimizations: true,
    workerThreads: false,
    cpus: 1,
    staticGenerationMaxConcurrency: 1,
  },

  // On Vercel, do not reuse webpack's on-disk cache from the previous deploy.
  // WHY: two builds in a row (90b95c4, 7d3fd57) froze at "Creating an optimized
  // production build" for 45+ minutes right after "Restored build cache", while
  // the same commit compiles in ~66s locally. Compiling from scratch costs about
  // a minute; a frozen build costs the whole deploy.
  // Dev (`next dev`) uses Turbopack, which refuses to start when only a webpack
  // config exists; this empty config tells it that is intended.
  turbopack: {},
  webpack: (config, { dev }) => {
    // 4/12: locally too — the on-disk cache had grown to 14 GB and the build ran out of memory loading it
    // (three builds in a row died at ~9 GB). From scratch is a few minutes and stays well under the heap.
    if (!dev) config.cache = false;
    return config;
  },

  // Image remote patterns — add domains your images are served from.
  images: {
    formats: ["image/avif", "image/webp"],
    remotePatterns: [
      {
        protocol: "https",
        hostname: "res.cloudinary.com",
      },
    ],
  },

  // S658 (pentest 9/12): public/build-info.json held the commit + build time for anyone — answered by /api/version
  // instead (beforeFiles runs before the public folder), which gives strangers only the opaque build id.
  async rewrites() {
    return { beforeFiles: [{ source: '/build-info.json', destination: '/api/version' }], afterFiles: [], fallback: [] }
  },

  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          {
            key: "Cache-Control",
            value: "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0",
          },
          {
            key: "Service-Worker-Allowed",
            value: "/",
          },
        ],
      },
      {
        source: "/manifest.json",
        headers: [
          {
            key: "Cache-Control",
            value: "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0",
          },
        ],
      },
      // Hardened security headers
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
      // Security part 3: HSTS + page protection (CSP, watch mode until CSP_ENFORCE=1). Pages only, not the JSON APIs.
      {
        source: "/((?!api/|workers/).*)",
        headers: browserProtectionHeaders(),
      },
      // Security part 3: the code-homework runners carry their own policy (eval only there, no page access)
      { source: "/workers/js-runner.js", headers: [{ key: "Content-Security-Policy", value: WORKER_CSP.js }] },
      { source: "/workers/py-runner.js", headers: [{ key: "Content-Security-Policy", value: WORKER_CSP.py }] },
      // LMS L5: the H5P player is shown in a (sandboxed) frame of our own lesson page
      {
        source: "/api/h5p/:path*",
        headers: [{ key: "X-Frame-Options", value: "SAMEORIGIN" }],
      },
    ];
  },
};

export default nextConfig;

