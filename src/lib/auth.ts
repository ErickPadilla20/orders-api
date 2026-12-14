import bcrypt from "bcryptjs";
import type { RequestHandler } from "express";
import jwt from "jsonwebtoken";

import { HttpError } from "./errors.js";

export type Role = "customer" | "admin";

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
  passwordHash: string;
}

export interface AuthClaims {
  sub: string;
  email: string;
  role: Role;
}

declare module "express-serve-static-core" {
  interface Request {
    user?: AuthClaims;
  }
}

const TOKEN_TTL_SECONDS = 60 * 60; // 1 hora

export function signToken(user: User, secret: string): { token: string; expiresIn: number } {
  const claims: AuthClaims = { sub: user.id, email: user.email, role: user.role };
  const token = jwt.sign(claims, secret, {
    algorithm: "HS256",
    expiresIn: TOKEN_TTL_SECONDS,
    issuer: "orders-api",
  });
  return { token, expiresIn: TOKEN_TTL_SECONDS };
}

export function verifyPassword(password: string, hash: string): boolean {
  return bcrypt.compareSync(password, hash);
}

export function hashPassword(password: string): string {
  return bcrypt.hashSync(password, 10);
}

/** Exige un Bearer token válido. Solo acepta HS256 emitido por esta API. */
export function requireAuth(secret: string): RequestHandler {
  return (req, _res, next) => {
    const header = req.get("authorization") ?? "";
    const [scheme, token] = header.split(" ");
    if (scheme !== "Bearer" || !token) {
      next(new HttpError(401, "unauthorized", "Falta el token (Authorization: Bearer <token>)"));
      return;
    }
    try {
      const payload = jwt.verify(token, secret, { algorithms: ["HS256"], issuer: "orders-api" });
      req.user = payload as AuthClaims;
      next();
    } catch (e) {
      const expired = e instanceof jwt.TokenExpiredError;
      next(new HttpError(401, expired ? "token_expired" : "invalid_token", expired ? "Token vencido" : "Token inválido"));
    }
  };
}

export function requireRole(role: Role): RequestHandler {
  return (req, _res, next) => {
    if (req.user?.role !== role) {
      next(new HttpError(403, "forbidden", `Requiere rol ${role}`));
      return;
    }
    next();
  };
}
