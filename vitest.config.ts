import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      // Entradas de arranque: solo enlazan piezas ya probadas
      exclude: ["src/server.ts", "src/index.ts", "src/build-info.ts"],
      reporter: ["text", "json-summary", "html"],
      // El objetivo del proyecto: CI falla por debajo de 80 %
      thresholds: { lines: 80, statements: 80, functions: 80, branches: 80 },
    },
  },
});
