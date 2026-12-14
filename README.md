# orders-api

API REST de pedidos con **autenticación JWT**, **validación** de entrada, **pruebas automatizadas** y **CI/CD**: cada push a `main` se prueba y, si pasa, se despliega solo.

**Objetivo:** cobertura de pruebas ≥ 80 % (CI falla por debajo) y despliegue automático en cada push.

**Stack:** Node.js 22 · Express 5 · TypeScript · Zod · jsonwebtoken · Vitest + Supertest · Docker · GitHub Actions · Vercel

**Demo:** https://orders-api-zerorypers-projects.vercel.app · [`/openapi.json`](https://orders-api-zerorypers-projects.vercel.app/openapi.json) · [`/version`](https://orders-api-zerorypers-projects.vercel.app/version)

## Resultados (13 de diciembre de 2026)

| Métrica | Valor |
|---|---|
| Cobertura de pruebas (líneas / ramas / funciones) | **99.3 % / 97.3 % / 97.8 %** con 43 pruebas — mínimo exigido por CI: 80 % |
| Despliegues automáticos exitosos | **6 de 6** pushes a `main` desde que quedó configurado el proyecto |
| Commit → producción, mediana | **1 min 25 s** (p90 1 min 28 s, máx. 1 min 29 s) |
| Verificación en producción | Cada despliegue: SHA correcto, login, creación de pedido y 401 sin token |

Los dos primeros despliegues fallaron mientras se configuraba: faltaba el secreto de Vercel y Vercel tomaba `src/app.ts` como punto de entrada. Se corrigieron en el pipeline; en ningún caso llegó una versión rota a producción.

## Endpoints

| Método | Ruta | Auth | Qué hace |
|---|---|---|---|
| POST | `/auth/login` | — | Devuelve un JWT (HS256, 1 h). Máx. 10 intentos / 15 min por IP |
| GET | `/orders` | Bearer | Lista paginada (`limit`, `offset`) y filtrable (`status`). Un cliente ve solo los suyos; un admin, todos |
| POST | `/orders` | Bearer | Crea un pedido; el total se calcula en el servidor |
| GET | `/orders/:id` | Bearer | Detalle. A otro cliente le responde 404, no 403, para no revelar que existe |
| PATCH | `/orders/:id/status` | Bearer | Cambia el estado según la máquina de estados (abajo) |
| DELETE | `/orders/:id` | Bearer (admin) | Borra el pedido |
| GET | `/health`, `/version` | — | Salud y SHA del commit desplegado |
| GET | `/openapi.json` | — | Contrato OpenAPI 3.1 |

**Estados:** `pending → paid → shipped → delivered`, y `cancelled` solo desde `pending` o `paid`. Un cliente solo puede cancelar; avanzar el pedido es de admin. Una transición inválida responde **409** con las transiciones permitidas.

**Errores:** siempre `{"error": {"code", "message", "details?"}}`. Validación → 400 con la ruta de cada campo inválido.

## Pruébalo

Usuarios de demostración (públicos a propósito): `cliente@demo.dev`, `otro@demo.dev` (rol cliente) y `admin@demo.dev` (rol admin), todos con la contraseña `demo-password-123`.

```bash
URL=https://orders-api-zerorypers-projects.vercel.app   # o http://localhost:3000
TOKEN=$(curl -s $URL/auth/login -H 'content-type: application/json' \
  -d '{"email":"cliente@demo.dev","password":"demo-password-123"}' | jq -r .data.accessToken)

curl -s $URL/orders -H "authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"currency":"MXN","items":[{"sku":"TSHIRT-M","quantity":2,"unitPriceCents":25000}]}'

curl -s "$URL/orders?status=pending&limit=10" -H "authorization: Bearer $TOKEN"
```

## Desarrollo local

```bash
npm ci
npm run dev                 # http://localhost:3000 con recarga
npm run test:coverage       # pruebas + reporte de cobertura (coverage/index.html)
npm run typecheck && npm run lint

docker build -t orders-api .
docker run -p 3000:3000 -e JWT_SECRET=$(openssl rand -hex 32) orders-api
```

## Pipeline

```mermaid
flowchart LR
    push[push a main] --> T[typecheck + lint]
    T --> C[pruebas + cobertura<br/>falla si &lt; 80 %]
    push --> D[build y smoke test<br/>del contenedor Docker]
    C --> V[configurar proyecto Vercel]
    D --> V
    V --> B[vercel build + deploy --prod]
    B --> S[smoke test en producción:<br/>versión, login, crear pedido, 401 sin token]
    S --> M[métrica commit → producción]
```

- **Un solo secreto** en GitHub: `VERCEL_TOKEN` (o `TOKEN`). `scripts/configure-vercel.sh` crea el proyecto si no existe, desactiva la protección de despliegues (demo pública) y genera `JWT_SECRET` una sola vez directo en Vercel, cifrado: no está en el repo ni en GitHub.
- El SHA del commit se graba en `src/build-info.ts` antes del build, y el pipeline comprueba que producción sirve exactamente ese SHA.

## Decisiones de diseño

- **Capa `Store`** (interfaz): hoy en memoria; cambiar a Postgres no toca las rutas ni las pruebas de la API.
- **JWT:** solo HS256 y `issuer` fijo, así que se rechazan tokens `alg: none` o firmados con otro secreto (hay pruebas para ambos casos). La app no arranca con un secreto de menos de 32 caracteres.
- **Login:** mismo mensaje si el usuario no existe o la contraseña está mal; contraseñas con bcrypt; límite de intentos.
- **Cabeceras de seguridad** para API JSON: CSP `default-src 'none'`, `nosniff`, `X-Frame-Options: DENY`, HSTS.
- **Dinero en centavos enteros** (`unitPriceCents`) para evitar errores de punto flotante.

## Limitaciones (es una demo)

- El almacenamiento es en memoria: en Vercel cada instancia tiene sus propios datos y se pierden al reiniciarse. Para producción real: Postgres detrás de la interfaz `Store`.
- El límite de intentos de login también es por instancia.
- Los usuarios son fijos (no hay registro).
