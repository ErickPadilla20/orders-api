import { beforeEach, describe, expect, it } from "vitest";

import { login, makeApp, sampleOrder } from "./helpers.js";

type Api = ReturnType<typeof makeApp>["api"];
let api: Api;
let customer: string;
let other: string;
let admin: string;

const auth = (t: string) => ({ authorization: `Bearer ${t}` });

beforeEach(async () => {
  ({ api } = makeApp());
  [customer, other, admin] = await Promise.all([
    login(api, "cliente@demo.dev"),
    login(api, "otro@demo.dev"),
    login(api, "admin@demo.dev"),
  ]);
});

async function createOrder(token = customer, body: object = sampleOrder) {
  return api.post("/orders").set(auth(token)).send(body);
}

describe("POST /orders", () => {
  it("crea el pedido, calcula el total y responde 201 con Location", async () => {
    const res = await createOrder();
    expect(res.status).toBe(201);
    expect(res.headers.location).toBe(`/orders/${res.body.data.id}`);
    expect(res.body.data).toMatchObject({ status: "pending", totalCents: 65000, currency: "MXN", ownerId: "u-customer-1" });
  });

  it("usa MXN por defecto", async () => {
    const res = await createOrder(customer, { items: sampleOrder.items });
    expect(res.body.data.currency).toBe("MXN");
  });

  it.each([
    [{ items: [] }, "items"],
    [{ items: [{ sku: "x", quantity: 1, unitPriceCents: 100 }] }, "items.0.sku"],
    [{ items: [{ sku: "ABC", quantity: 0, unitPriceCents: 100 }] }, "items.0.quantity"],
    [{ items: [{ sku: "ABC", quantity: 1.5, unitPriceCents: 100 }] }, "items.0.quantity"],
    [{ items: [{ sku: "ABC", quantity: 1, unitPriceCents: -5 }] }, "items.0.unitPriceCents"],
    [{ currency: "EUR", items: sampleOrder.items }, "currency"],
  ])("rechaza %j", async (body, path) => {
    const res = await createOrder(customer, body);
    expect(res.status).toBe(400);
    expect(res.body.error.details.map((d: { path: string }) => d.path)).toContain(path);
  });
});

describe("GET /orders", () => {
  it("un cliente solo ve sus pedidos; el admin ve todos", async () => {
    await createOrder(customer);
    await createOrder(other);
    const mine = await api.get("/orders").set(auth(customer));
    const all = await api.get("/orders").set(auth(admin));
    expect(mine.body.pagination.total).toBe(1);
    expect(mine.body.data[0].ownerId).toBe("u-customer-1");
    expect(all.body.pagination.total).toBe(2);
  });

  it("pagina y filtra por estado", async () => {
    for (let i = 0; i < 3; i++) await createOrder();
    const first = (await createOrder()).body.data.id;
    await api.patch(`/orders/${first}/status`).set(auth(customer)).send({ status: "cancelled" });

    const page = await api.get("/orders?limit=2&offset=1").set(auth(customer));
    expect(page.body.data).toHaveLength(2);
    expect(page.body.pagination).toEqual({ total: 4, limit: 2, offset: 1 });

    const cancelled = await api.get("/orders?status=cancelled").set(auth(customer));
    expect(cancelled.body.data.map((o: { id: string }) => o.id)).toEqual([first]);
  });

  it("valida la query", async () => {
    const res = await api.get("/orders?limit=500&status=perdido").set(auth(customer));
    expect(res.status).toBe(400);
  });
});

describe("GET /orders/:id", () => {
  it("devuelve el pedido a su dueño y al admin", async () => {
    const id = (await createOrder()).body.data.id;
    expect((await api.get(`/orders/${id}`).set(auth(customer))).status).toBe(200);
    expect((await api.get(`/orders/${id}`).set(auth(admin))).status).toBe(200);
  });

  it("responde 404 a otro cliente para no revelar que existe", async () => {
    const id = (await createOrder()).body.data.id;
    const res = await api.get(`/orders/${id}`).set(auth(other));
    expect(res.status).toBe(404);
  });

  it("valida que el id sea UUID", async () => {
    const res = await api.get("/orders/123").set(auth(customer));
    expect(res.status).toBe(400);
  });
});

describe("PATCH /orders/:id/status", () => {
  it("el admin avanza el pedido por todo el flujo", async () => {
    const id = (await createOrder()).body.data.id;
    for (const status of ["paid", "shipped", "delivered"]) {
      const res = await api.patch(`/orders/${id}/status`).set(auth(admin)).send({ status });
      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe(status);
    }
  });

  it("rechaza transiciones inválidas con 409 y dice cuáles se permiten", async () => {
    const id = (await createOrder()).body.data.id;
    const res = await api.patch(`/orders/${id}/status`).set(auth(admin)).send({ status: "delivered" });
    expect(res.status).toBe(409);
    expect(res.body.error.details.allowed).toEqual(["paid", "cancelled"]);
  });

  it("un cliente puede cancelar pero no marcar como pagado", async () => {
    const id = (await createOrder()).body.data.id;
    const paid = await api.patch(`/orders/${id}/status`).set(auth(customer)).send({ status: "paid" });
    expect(paid.status).toBe(403);
    const cancelled = await api.patch(`/orders/${id}/status`).set(auth(customer)).send({ status: "cancelled" });
    expect(cancelled.status).toBe(200);
  });

  it("no se puede cancelar un pedido enviado", async () => {
    const id = (await createOrder()).body.data.id;
    await api.patch(`/orders/${id}/status`).set(auth(admin)).send({ status: "paid" });
    await api.patch(`/orders/${id}/status`).set(auth(admin)).send({ status: "shipped" });
    const res = await api.patch(`/orders/${id}/status`).set(auth(customer)).send({ status: "cancelled" });
    expect(res.status).toBe(409);
  });

  it("otro cliente no puede tocar el pedido", async () => {
    const id = (await createOrder()).body.data.id;
    const res = await api.patch(`/orders/${id}/status`).set(auth(other)).send({ status: "cancelled" });
    expect(res.status).toBe(404);
  });
});

describe("DELETE /orders/:id", () => {
  it("solo el admin puede borrar", async () => {
    const id = (await createOrder()).body.data.id;
    expect((await api.delete(`/orders/${id}`).set(auth(customer))).status).toBe(403);
    expect((await api.delete(`/orders/${id}`).set(auth(admin))).status).toBe(204);
    expect((await api.delete(`/orders/${id}`).set(auth(admin))).status).toBe(404);
  });
});
