import { randomUUID } from "node:crypto";

import type { RequestHandler } from "express";

/** Cabeceras de seguridad para una API que solo responde JSON. */
export const securityHeaders: RequestHandler = (_req, res, next) => {
  res.set({
    "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
    "Cross-Origin-Resource-Policy": "same-site",
  });
  next();
};

/** Propaga X-Request-Id (o genera uno) para poder rastrear cada petición en los logs. */
export const requestId: RequestHandler = (req, res, next) => {
  const incoming = req.get("x-request-id");
  const id = incoming && /^[\w-]{1,64}$/.test(incoming) ? incoming : randomUUID();
  res.set("X-Request-Id", id);
  next();
};
