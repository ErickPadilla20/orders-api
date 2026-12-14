// Punto de entrada para Vercel: exporta la app de Express (Vercel la sirve como función).
// Vercel detecta la entrada buscando un archivo que importe "express".
import type { Express } from "express";

import { createApp } from "./create-app.js";
import { defaultStore, jwtSecretFromEnv, readVersion } from "./config.js";

const app: Express = createApp({ store: defaultStore(), jwtSecret: jwtSecretFromEnv(), version: readVersion() });

export default app;
