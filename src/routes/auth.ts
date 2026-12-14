import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";

import { signToken, verifyPassword } from "../lib/auth.js";
import { HttpError } from "../lib/errors.js";
import type { Store } from "../lib/store.js";

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email("Correo inválido")),
  password: z.string().min(1, "Falta la contraseña").max(200),
});

export function authRouter(store: Store, secret: string, opts: { loginLimit: number }): Router {
  const router = Router();

  // Frena fuerza bruta: N intentos por IP cada 15 minutos
  const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: opts.loginLimit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (_req, _res, next) =>
      next(new HttpError(429, "too_many_attempts", "Demasiados intentos, espera unos minutos")),
  });

  router.post("/login", limiter, (req, res) => {
    const { email, password } = loginSchema.parse(req.body);
    const user = store.findUserByEmail(email);
    // Mismo mensaje si no existe el usuario o la contraseña es incorrecta
    if (!user || !verifyPassword(password, user.passwordHash)) {
      throw new HttpError(401, "invalid_credentials", "Correo o contraseña incorrectos");
    }
    const { token, expiresIn } = signToken(user, secret);
    res.json({
      data: {
        accessToken: token,
        tokenType: "Bearer",
        expiresIn,
        user: { id: user.id, email: user.email, name: user.name, role: user.role },
      },
    });
  });

  return router;
}
