import request from "supertest";

import { createApp } from "../src/create-app.js";
import { demoUsers } from "../src/config.js";
import { InMemoryStore } from "../src/lib/store.js";

export const SECRET = "test-secret-with-at-least-32-characters!!";
export const PASSWORD = "test-password";

export function makeApp(opts: { loginLimit?: number } = {}) {
  const store = new InMemoryStore(demoUsers(PASSWORD));
  const app = createApp({ store, jwtSecret: SECRET, version: { gitSha: "abc123", buildTime: "t" }, ...opts });
  return { app, store, api: request(app) };
}

export async function login(api: ReturnType<typeof request>, email: string): Promise<string> {
  const res = await api.post("/auth/login").send({ email, password: PASSWORD });
  if (res.status !== 200) throw new Error(`login failed ${res.status}`);
  return res.body.data.accessToken as string;
}

export const sampleOrder = {
  currency: "MXN",
  items: [
    { sku: "TSHIRT-M", quantity: 2, unitPriceCents: 25000 },
    { sku: "MUG-01", quantity: 1, unitPriceCents: 15000 },
  ],
};
