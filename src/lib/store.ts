import { randomUUID } from "node:crypto";

import type { User } from "./auth.js";

export const ORDER_STATUSES = ["pending", "paid", "shipped", "delivered", "cancelled"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** Transiciones permitidas: el estado solo avanza; cancelar solo antes de enviar. */
export const TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  pending: ["paid", "cancelled"],
  paid: ["shipped", "cancelled"],
  shipped: ["delivered"],
  delivered: [],
  cancelled: [],
};

export interface OrderItem {
  sku: string;
  quantity: number;
  unitPriceCents: number;
}

export interface Order {
  id: string;
  ownerId: string;
  items: OrderItem[];
  totalCents: number;
  currency: "MXN" | "USD";
  status: OrderStatus;
  createdAt: string;
  updatedAt: string;
}

export interface ListOptions {
  ownerId?: string;
  status?: OrderStatus;
  limit: number;
  offset: number;
}

/** Interfaz de persistencia: hoy en memoria, mañana Postgres sin tocar las rutas. */
export interface Store {
  findUserByEmail(email: string): User | undefined;
  createOrder(input: Pick<Order, "ownerId" | "items" | "currency">): Order;
  getOrder(id: string): Order | undefined;
  listOrders(opts: ListOptions): { items: Order[]; total: number };
  updateStatus(id: string, status: OrderStatus): Order;
  deleteOrder(id: string): boolean;
}

export function orderTotal(items: OrderItem[]): number {
  return items.reduce((sum, i) => sum + i.quantity * i.unitPriceCents, 0);
}

export class InMemoryStore implements Store {
  private orders = new Map<string, Order>();

  constructor(
    private readonly users: User[],
    private readonly now: () => Date = () => new Date(),
  ) {}

  findUserByEmail(email: string): User | undefined {
    return this.users.find((u) => u.email.toLowerCase() === email.toLowerCase());
  }

  createOrder(input: Pick<Order, "ownerId" | "items" | "currency">): Order {
    const ts = this.now().toISOString();
    const order: Order = {
      id: randomUUID(),
      ...input,
      totalCents: orderTotal(input.items),
      status: "pending",
      createdAt: ts,
      updatedAt: ts,
    };
    this.orders.set(order.id, order);
    return order;
  }

  getOrder(id: string): Order | undefined {
    return this.orders.get(id);
  }

  listOrders({ ownerId, status, limit, offset }: ListOptions): { items: Order[]; total: number } {
    const all = [...this.orders.values()]
      .filter((o) => (ownerId ? o.ownerId === ownerId : true))
      .filter((o) => (status ? o.status === status : true))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return { items: all.slice(offset, offset + limit), total: all.length };
  }

  updateStatus(id: string, status: OrderStatus): Order {
    const order = this.orders.get(id);
    if (!order) throw new Error(`order ${id} not found`);
    const updated = { ...order, status, updatedAt: this.now().toISOString() };
    this.orders.set(id, updated);
    return updated;
  }

  deleteOrder(id: string): boolean {
    return this.orders.delete(id);
  }
}
