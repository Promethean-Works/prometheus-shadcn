import type { NextConfig } from "next"

const shared: NextConfig = {
  transpilePackages: ["@workspace/ui"],
  // Every route becomes <route>/index.html, served as static files.
  trailingSlash: true,
  images: { unoptimized: true },
}

export default function config(phase: string): NextConfig {
  if (phase === "phase-development-server") {
    return {
      ...shared,
      // Otherwise trailingSlash would 308 before proxying.
      skipTrailingSlashRedirect: true,
      // gzip buffers proxied SSE until the stream ends. Dev only.
      compress: false,
    }
  }
  return { ...shared, output: "export" }
}
