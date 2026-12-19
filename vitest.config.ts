// Yalnızca testler için (bunx vitest run). Uygulama/APK derlemesini etkilemez.
import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: { include: ["src/test/**/*.test.ts"], environment: "node" },
});
