import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    // GramJS references Node built-ins it never uses in the browser.
    resolveAlias: {
      fs: { browser: "./src/lib/shims/empty.ts" },
      net: { browser: "./src/lib/shims/empty.ts" },
      // GramJS's CryptoFile imports Node's `crypto` (used for the 2FA/SRP check).
      // In the browser, use GramJS's own WebCrypto implementation instead.
      crypto: { browser: "telegram/crypto/crypto" },
    },
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
