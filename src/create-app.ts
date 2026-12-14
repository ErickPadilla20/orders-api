import express, { type Express } from "express";

import { requireAuth } from "./lib/auth.js";
import { errorHandler, notFound } from "./lib/errors.js";
import { requestId, securityHeaders } from "./lib/security.js";
import type { Store } from "./lib/store.js";
import { openapi } from "./openapi.js";
import { authRouter } from "./routes/auth.js";
import { ordersRouter } from "./routes/orders.js";

export interface AppOptions {
  store: Store;
  jwtSecret: string;
  version?: { gitSha: string; buildTime: string };
  loginLimit?: number;
}

export function createApp({ store, jwtSecret, version, loginLimit = 10 }: AppOptions): Express {
  if (jwtSecret.length < 32) throw new Error("JWT_SECRET debe tener al menos 32 caracteres");

  const startedAt = Date.now();
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1); // detrás del proxy de Vercel: IP real para el rate limit
  app.use(requestId);
  app.use(securityHeaders);
  app.use(express.json({ limit: "100kb" }));

  app.get("/", (_req, res) => {
    res.json({
      service: "orders-api",
      endpoints: ["POST /auth/login", "GET/POST /orders", "GET /orders/:id", "PATCH /orders/:id/status", "DELETE /orders/:id"],
      openapi: "/openapi.json",
      source: "https://github.com/ErickPadilla20/orders-api",
    });
  });
  app.get("/openapi.json", (_req, res) => {
    res.json(openapi);
  });
  app.get("/health", (_req, res) => {
    res.set("Cache-Control", "no-store").json({ status: "ok", uptimeSeconds: Math.round((Date.now() - startedAt) / 1000) });
  });
  app.get("/version", (_req, res) => {
    res.set("Cache-Control", "no-store").json(version ?? { gitSha: "dev", buildTime: "unknown" });
  });

  app.use("/auth", authRouter(store, jwtSecret, { loginLimit }));
  app.use("/orders", requireAuth(jwtSecret), ordersRouter(store));

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
