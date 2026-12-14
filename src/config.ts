import { BUILD_INFO } from "./build-info.js";
import { hashPassword, type User } from "./lib/auth.js";
import { InMemoryStore } from "./lib/store.js";

export function readVersion(
  env: NodeJS.ProcessEnv = process.env,
  info: { gitSha: string; buildTime: string } = BUILD_INFO,
): { gitSha: string; buildTime: string } {
  return {
    gitSha: env.GIT_SHA ?? (info.gitSha !== "dev" ? info.gitSha : undefined) ?? env.VERCEL_GIT_COMMIT_SHA ?? "dev",
    buildTime: env.BUILD_TIME ?? info.buildTime,
  };
}

/** Usuarios de demostración, públicos a propósito (documentados en el README). */
export function demoUsers(password = process.env.DEMO_PASSWORD ?? "demo-password-123"): User[] {
  const hash = hashPassword(password);
  return [
    { id: "u-customer-1", email: "cliente@demo.dev", name: "Cliente Demo", role: "customer", passwordHash: hash },
    { id: "u-customer-2", email: "otro@demo.dev", name: "Otro Cliente", role: "customer", passwordHash: hash },
    { id: "u-admin-1", email: "admin@demo.dev", name: "Admin Demo", role: "admin", passwordHash: hash },
  ];
}

export function jwtSecretFromEnv(env: NodeJS.ProcessEnv = process.env): string {
  const secret = env.JWT_SECRET;
  if (secret) return secret;
  if (env.NODE_ENV === "production" || env.VERCEL) {
    throw new Error("Falta JWT_SECRET en producción");
  }
  return "solo-para-desarrollo-local-no-usar-en-produccion";
}

export function defaultStore(): InMemoryStore {
  return new InMemoryStore(demoUsers());
}
