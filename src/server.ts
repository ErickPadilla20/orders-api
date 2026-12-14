// Punto de entrada para Docker y desarrollo local.
import app from "./index.js";

const port = Number(process.env.PORT ?? 3000);
app.listen(port, () => {
  console.log(`orders-api escuchando en http://localhost:${port}`);
});
