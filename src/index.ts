// Punto de entrada para Vercel: exporta la app de Express (Vercel la sirve como función).
import { createApp } from "./app.js";
import { defaultStore, jwtSecretFromEnv, readVersion } from "./config.js";

const app = createApp({ store: defaultStore(), jwtSecret: jwtSecretFromEnv(), version: readVersion() });

export default app;
