import fs from "fs";
import express from "express";
import { createServer } from "http";
import path from "path";
import { fileURLToPath } from "url";
import { api, startScheduler } from "./api";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
// Load .env if present (Node 22 built-in, no dotenv needed)
if (fs.existsSync(".env")) process.loadEnvFile(".env");

const isProd = process.env.NODE_ENV === "production";

async function startServer() {
  const app = express();
  const server = createServer(app);

  // Optional password protection for the whole app (recommended once real leads are stored).
  const password = process.env.APP_PASSWORD;
  if (password) {
    app.use((req, res, next) => {
      if (req.path === "/api/ingest") return next(); // has its own token
      const [, b64] = (req.get("authorization") ?? "").split(" ");
      const [, pass] = Buffer.from(b64 ?? "", "base64").toString().split(":");
      if (pass === password) return next();
      res.set("WWW-Authenticate", 'Basic realm="BELeEF"').status(401).send("Authentication required");
    });
  }

  app.use("/api", api);

  if (isProd) {
    const staticPath = path.resolve(__dirname, "public");
    app.use(express.static(staticPath));
    app.get("*", (_req, res) => res.sendFile(path.join(staticPath, "index.html")));
  } else {
    // Dev: serve the React app through Vite middleware so `pnpm dev` is one process.
    const { createServer: createVite } = await import("vite");
    const vite = await createVite({
      configFile: path.resolve(__dirname, "..", "vite.config.ts"),
      server: { middlewareMode: true, hmr: { server } },
      appType: "spa",
    });
    app.use(vite.middlewares);
  }

  const port = Number(process.env.PORT || 3000);
  const host = process.env.HOST || "127.0.0.1";
  server.listen(port, host, () => {
    console.log(`BELeEF prospecting running on http://${host === "0.0.0.0" ? "localhost" : host}:${port}/`);
    startScheduler();
  });
}

startServer().catch((e) => {
  console.error(e);
  process.exit(1);
});
