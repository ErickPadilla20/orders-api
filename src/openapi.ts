/** Contrato mínimo de la API (OpenAPI 3.1), servido en /openapi.json. */
export const openapi = {
  openapi: "3.1.0",
  info: { title: "orders-api", version: "1.0.0", description: "API de pedidos con autenticación JWT" },
  components: {
    securitySchemes: { bearer: { type: "http", scheme: "bearer", bearerFormat: "JWT" } },
    schemas: {
      OrderItem: {
        type: "object",
        required: ["sku", "quantity", "unitPriceCents"],
        properties: {
          sku: { type: "string", pattern: "^[A-Z0-9-]{3,32}$" },
          quantity: { type: "integer", minimum: 1, maximum: 999 },
          unitPriceCents: { type: "integer", minimum: 1 },
        },
      },
      Error: {
        type: "object",
        properties: {
          error: { type: "object", properties: { code: { type: "string" }, message: { type: "string" } } },
        },
      },
    },
  },
  paths: {
    "/auth/login": { post: { summary: "Inicia sesión y devuelve un JWT", responses: { 200: {}, 400: {}, 401: {}, 429: {} } } },
    "/orders": {
      get: { summary: "Lista pedidos", security: [{ bearer: [] }], responses: { 200: {}, 401: {} } },
      post: { summary: "Crea un pedido", security: [{ bearer: [] }], responses: { 201: {}, 400: {}, 401: {} } },
    },
    "/orders/{id}": {
      get: { summary: "Detalle de un pedido", security: [{ bearer: [] }], responses: { 200: {}, 404: {} } },
      delete: { summary: "Borra un pedido (admin)", security: [{ bearer: [] }], responses: { 204: {}, 403: {}, 404: {} } },
    },
    "/orders/{id}/status": {
      patch: { summary: "Cambia el estado", security: [{ bearer: [] }], responses: { 200: {}, 403: {}, 409: {} } },
    },
  },
} as const;
