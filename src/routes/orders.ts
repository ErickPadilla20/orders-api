import { Router } from "express";
import { z } from "zod";

import { requireRole } from "../lib/auth.js";
import { HttpError } from "../lib/errors.js";
import { ORDER_STATUSES, type Order, type Store, TRANSITIONS } from "../lib/store.js";

const createOrderSchema = z.object({
  currency: z.enum(["MXN", "USD"]).default("MXN"),
  items: z
    .array(
      z.object({
        sku: z.string().trim().regex(/^[A-Z0-9-]{3,32}$/, "SKU: 3-32 caracteres A-Z, 0-9 o guion"),
        quantity: z.number().int().min(1).max(999),
        unitPriceCents: z.number().int().min(1).max(10_000_000),
      }),
    )
    .min(1, "El pedido necesita al menos un artículo")
    .max(50),
});

const listQuerySchema = z.object({
  status: z.enum(ORDER_STATUSES).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

const statusSchema = z.object({ status: z.enum(ORDER_STATUSES) });
const idSchema = z.object({ id: z.uuid("id debe ser un UUID") });

export function ordersRouter(store: Store): Router {
  const router = Router();

  /** Un cliente solo ve sus pedidos; un admin ve todos. 404 (no 403) para no revelar que existe. */
  function loadVisible(id: string, userId: string, isAdmin: boolean): Order {
    const order = store.getOrder(id);
    if (!order || (!isAdmin && order.ownerId !== userId)) {
      throw new HttpError(404, "order_not_found", "Pedido no encontrado");
    }
    return order;
  }

  router.get("/", (req, res) => {
    const q = listQuerySchema.parse(req.query);
    const isAdmin = req.user!.role === "admin";
    const { items, total } = store.listOrders({
      ownerId: isAdmin ? undefined : req.user!.sub,
      status: q.status,
      limit: q.limit,
      offset: q.offset,
    });
    res.json({ data: items, pagination: { total, limit: q.limit, offset: q.offset } });
  });

  router.post("/", (req, res) => {
    const body = createOrderSchema.parse(req.body);
    const order = store.createOrder({ ownerId: req.user!.sub, items: body.items, currency: body.currency });
    res.status(201).location(`/orders/${order.id}`).json({ data: order });
  });

  router.get("/:id", (req, res) => {
    const { id } = idSchema.parse(req.params);
    res.json({ data: loadVisible(id, req.user!.sub, req.user!.role === "admin") });
  });

  router.patch("/:id/status", (req, res) => {
    const { id } = idSchema.parse(req.params);
    const { status } = statusSchema.parse(req.body);
    const isAdmin = req.user!.role === "admin";
    const order = loadVisible(id, req.user!.sub, isAdmin);

    // Un cliente solo puede cancelar; avanzar el pedido (pagar, enviar, entregar) es de admin
    if (!isAdmin && status !== "cancelled") {
      throw new HttpError(403, "forbidden", "Solo un admin puede cambiar el pedido a ese estado");
    }
    if (!TRANSITIONS[order.status].includes(status)) {
      throw new HttpError(409, "invalid_transition", `No se puede pasar de ${order.status} a ${status}`, {
        allowed: TRANSITIONS[order.status],
      });
    }
    res.json({ data: store.updateStatus(id, status) });
  });

  router.delete("/:id", requireRole("admin"), (req, res) => {
    const { id } = idSchema.parse(req.params);
    if (!store.deleteOrder(id)) throw new HttpError(404, "order_not_found", "Pedido no encontrado");
    res.status(204).end();
  });

  return router;
}
