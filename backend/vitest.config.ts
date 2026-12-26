import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL(".", import.meta.url)) },
  },
  // Exported Redis credentials in the shell must not make tests write to the real database.
  // Tests use a fixed non-secret 32-byte encryption key; live/production requires a real one.
  test: {
    env: {
      UPSTASH_REDIS_REST_URL: "",
      UPSTASH_REDIS_REST_TOKEN: "",
      DATA_ENCRYPTION_KEY: "07".repeat(32),
    },
  },
});
