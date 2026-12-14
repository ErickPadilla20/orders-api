import jwt from "jsonwebtoken";
import { describe, expect, it } from "vitest";

import { createApp } from "../src/create-app.js";
import { InMemoryStore } from "../src/lib/store.js";
import { login, makeApp, PASSWORD, SECRET } from "./helpers.js";

describe("POST /auth/login", () => {
  it("devuelve un JWT con el rol del usuario", async () => {
    const { api } = makeApp();
    const res = await api.post("/auth/login").send({ email: "admin@demo.dev", password: PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.data.tokenType).toBe("Bearer");
    const claims = jwt.verify(res.body.data.accessToken, SECRET) as jwt.JwtPayload;
    expect(claims.role).toBe("admin");
    expect(claims.iss).toBe("orders-api");
    expect(res.body.data.user).not.toHaveProperty("passwordHash");
  });

  it("acepta el correo con mayúsculas o espacios", async () => {
    const { api } = makeApp();
    const res = await api.post("/auth/login").send({ email: "  Cliente@Demo.DEV ", password: PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.data.user.email).toBe("cliente@demo.dev");
  });

  it("no distingue entre usuario inexistente y contraseña incorrecta", async () => {
    const { api } = makeApp();
    const a = await api.post("/auth/login").send({ email: "nadie@demo.dev", password: "x" });
    const b = await api.post("/auth/login").send({ email: "admin@demo.dev", password: "incorrecta" });
    expect(a.status).toBe(401);
    expect(b.status).toBe(401);
    expect(a.body).toEqual(b.body);
  });

  it("valida el cuerpo", async () => {
    const { api } = makeApp();
    const res = await api.post("/auth/login").send({ email: "no-es-correo" });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("validation_error");
    expect(res.body.error.details.map((d: { path: string }) => d.path)).toEqual(["email", "password"]);
  });

  it("rechaza JSON mal formado", async () => {
    const { api } = makeApp();
    const res = await api.post("/auth/login").set("content-type", "application/json").send("{mal");
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("invalid_json");
  });

  it("limita intentos de inicio de sesión", async () => {
    const { api } = makeApp({ loginLimit: 2 });
    await api.post("/auth/login").send({ email: "a@demo.dev", password: "x" });
    await api.post("/auth/login").send({ email: "a@demo.dev", password: "x" });
    const res = await api.post("/auth/login").send({ email: "a@demo.dev", password: "x" });
    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe("too_many_attempts");
  });
});

describe("protección de /orders", () => {
  it("exige token", async () => {
    const { api } = makeApp();
    const res = await api.get("/orders");
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("unauthorized");
  });

  it("rechaza tokens firmados con otro secreto", async () => {
    const { api } = makeApp();
    const forged = jwt.sign({ sub: "u-admin-1", role: "admin" }, "otro-secreto-de-al-menos-32-caracteres!!", {
      issuer: "orders-api",
    });
    const res = await api.get("/orders").set("authorization", `Bearer ${forged}`);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("invalid_token");
  });

  it("rechaza tokens sin firma (alg none)", async () => {
    const { api } = makeApp();
    const unsigned = jwt.sign({ sub: "u-admin-1", role: "admin", iss: "orders-api" }, "", { algorithm: "none" });
    const res = await api.get("/orders").set("authorization", `Bearer ${unsigned}`);
    expect(res.status).toBe(401);
  });

  it("distingue tokens vencidos", async () => {
    const { api } = makeApp();
    const expired = jwt.sign({ sub: "u-admin-1", role: "admin", exp: Math.floor(Date.now() / 1000) - 10 }, SECRET, {
      issuer: "orders-api",
    });
    const res = await api.get("/orders").set("authorization", `Bearer ${expired}`);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("token_expired");
  });

  it("acepta un token válido", async () => {
    const { api } = makeApp();
    const token = await login(api, "cliente@demo.dev");
    const res = await api.get("/orders").set("authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
  });
});

describe("configuración", () => {
  it("no arranca con un secreto corto", () => {
    expect(() => createApp({ store: new InMemoryStore([]), jwtSecret: "corto" })).toThrow(/32 caracteres/);
  });
});
