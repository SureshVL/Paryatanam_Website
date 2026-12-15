import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import cors from "cors";
import express from "express";
import "dotenv/config";
// @ts-expect-error JS module without declaration file
import { registerApiRoutes } from "./backend/server.js";
// @ts-expect-error JS module without declaration file
import { UPLOADS_DIR, ensureMediaDirs } from "./backend/siteMedia.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT ?? 3000);
const isProduction = process.env.NODE_ENV === "production";

async function startServer() {
  const app = express();
  app.set("trust proxy", 1);
  app.use(cors());
  app.use(express.json({ limit: "35mb" }));

  ensureMediaDirs();
  app.use(
    "/uploads/site-photos",
    express.static(UPLOADS_DIR, { maxAge: isProduction ? "7d" : 0 })
  );
  const fallbackUploadsDir = path.resolve(__dirname, "backend/uploads");
  fs.mkdirSync(path.join(fallbackUploadsDir, "site-photos"), { recursive: true });
  app.use("/uploads", express.static(fallbackUploadsDir));
  app.use("/uploads", (_req, res) => {
    res.status(404).end();
  });

  registerApiRoutes(app);

  if (isProduction) {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("/{*path}", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  } else {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  }

  app.listen(port, "0.0.0.0", () => {
    console.log(`Paryatanam Bharati server running at http://0.0.0.0:${port}`);
  });
}

startServer().catch((error) => {
  console.error("Failed to start server:", error);
  process.exit(1);
});
