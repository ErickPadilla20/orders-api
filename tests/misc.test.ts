import request from "supertest";
import { describe, expect, it, vi } from "vitest";

import { createApp } from "../src/create-app.js";
import { jwtSecretFromEnv, readVersion } from "../src/config.js";
import { InMemoryStore, orderTotal } from "../src/lib/store.js";
import { makeApp } from "./helpers.js";

describe("endpoints públicos", () => {
  it("/health y /version no se cachean", async () => {
    const { api } = makeApp();
    const health = await api.get("/health");
    expect(health.body).toMatchObject({ status: "ok" });
    expect(health.body.uptimeSeconds).toBeGreaterThanOrEqual(0);
    expect(health.headers["cache-control"]).toBe("no-store");
    const version = await api.get("/version");
    expect(version.body.gitSha).toBe("abc123");
  });

  it("/ lista los endpoints y trae cabeceras de seguridad", async () => {
    const { api } = makeApp();
    const res = await api.get("/");
    expect(res.body.service).toBe("orders-api");
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["x-frame-options"]).toBe("DENY");
    expect(res.headers["content-security-policy"]).toContain("default-src 'none'");
    expect(res.headers["x-powered-by"]).toBeUndefined();
  });

  it("propaga un X-Request-Id válido o genera uno", async () => {
    const { api } = makeApp();
    expect((await api.get("/health").set("x-request-id", "abc-123")).headers["x-request-id"]).toBe("abc-123");
    const generated = (await api.get("/health").set("x-request-id", "<script>")).headers["x-request-id"];
    expect(generated).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("publica el contrato OpenAPI", async () => {
    const { api } = makeApp();
    const res = await api.get("/openapi.json");
    expect(res.body.openapi).toBe("3.1.0");
    expect(Object.keys(res.body.paths)).toContain("/orders/{id}/status");
  });

  it("404 uniforme para rutas desconocidas", async () => {
    const { api } = makeApp();
    const res = await api.get("/nada");
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("not_found");
  });

  it("500 sin filtrar detalles internos", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const store = new InMemoryStore([]);
    vi.spyOn(store, "findUserByEmail").mockImplementation(() => {
      throw new Error("db caída");
    });
    const res = await request(createApp({ store, jwtSecret: "x".repeat(32) }))
      .post("/auth/login")
      .send({ email: "a@b.co", password: "x" });
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: { code: "internal_error", message: "Error interno" } });
    expect(JSON.stringify(res.body)).not.toContain("db caída");
    spy.mockRestore();
  });
});

describe("configuración", () => {
  it("readVersion: env > build-info > Vercel > dev", () => {
    expect(readVersion({ GIT_SHA: "env" }, { gitSha: "file", buildTime: "t" }).gitSha).toBe("env");
    expect(readVersion({}, { gitSha: "file", buildTime: "t" }).gitSha).toBe("file");
    expect(readVersion({ VERCEL_GIT_COMMIT_SHA: "v" }, { gitSha: "dev", buildTime: "t" }).gitSha).toBe("v");
    expect(readVersion({}, { gitSha: "dev", buildTime: "t" })).toEqual({ gitSha: "dev", buildTime: "t" });
  });

  it("jwtSecretFromEnv exige secreto en producción", () => {
    expect(jwtSecretFromEnv({ JWT_SECRET: "s" })).toBe("s");
    expect(() => jwtSecretFromEnv({ NODE_ENV: "production" })).toThrow(/JWT_SECRET/);
    expect(() => jwtSecretFromEnv({ VERCEL: "1" })).toThrow(/JWT_SECRET/);
    expect(jwtSecretFromEnv({})).toMatch(/desarrollo/);
  });
});

describe("store", () => {
  it("orderTotal suma cantidad × precio", () => {
    expect(orderTotal([{ sku: "A", quantity: 3, unitPriceCents: 100 }])).toBe(300);
    expect(orderTotal([])).toBe(0);
  });

  it("updateStatus falla si no existe", () => {
    expect(() => new InMemoryStore([]).updateStatus("x", "paid")).toThrow(/not found/);
  });

  it("ordena del más reciente al más antiguo", () => {
    let t = 0;
    const store = new InMemoryStore([], () => new Date(1_700_000_000_000 + t++ * 1000));
    const a = store.createOrder({ ownerId: "u", items: [], currency: "MXN" });
    const b = store.createOrder({ ownerId: "u", items: [], currency: "MXN" });
    expect(store.listOrders({ limit: 10, offset: 0 }).items.map((o) => o.id)).toEqual([b.id, a.id]);
  });
});
