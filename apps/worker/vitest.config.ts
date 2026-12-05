import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@taojia/chain-config": fileURLToPath(new URL("../../config/chain.json", import.meta.url)) },
  },
});
