import { fileURLToPath } from "node:url";
import { defineConfig } from "astro/config";
import react from "@astrojs/react";
import tailwindcss from "@tailwindcss/vite";

// Dev only. The two full-page demos under public/ are static exports with their own
// index.html per folder. Cloudflare resolves /orange-analytics/ to that file; the dev
// server does not, so rewrite directory-style requests to it.
const STANDALONE_DIRS = ["/orange-analytics", "/irep-claim"];

function serveStaticDirsInDev() {
  return {
    name: "serve-static-dirs-in-dev",
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        const u = req.url ?? "";
        if (STANDALONE_DIRS.some((dir) => u.startsWith(dir))) {
          const q = u.indexOf("?");
          const path = q >= 0 ? u.slice(0, q) : u;
          if (!/\.[a-zA-Z0-9]+$/.test(path)) req.url = path.replace(/\/$/, "") + "/index.html" + (q >= 0 ? u.slice(q) : "");
        }
        next();
      });
    },
  };
}

// Dev only. In production /api/* is answered by the Worker on the same origin. Here the
// Worker runs on its own port (`npm run dev:agent`), so forward /api/* to it. When it is not
// running the pages get a clean error and fall back to the offline matcher.
const AGENT = "http://localhost:8787";

function forwardApiInDev() {
  return {
    name: "forward-api-in-dev",
    enforce: "pre", // ahead of Astro's own middleware, which would answer /api/ask with a trailing-slash 404
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith("/api/")) return next();
        try {
          const chunks = [];
          for await (const chunk of req) chunks.push(chunk);
          const upstream = await fetch(AGENT + req.url, {
            method: req.method,
            headers: { "content-type": req.headers["content-type"] ?? "application/json", origin: `http://localhost:${server.config.server.port}` },
            body: req.method === "GET" || req.method === "HEAD" ? undefined : Buffer.concat(chunks),
          });
          res.statusCode = upstream.status;
          res.setHeader("content-type", upstream.headers.get("content-type") ?? "application/json");
          res.end(Buffer.from(await upstream.arrayBuffer()));
        } catch {
          res.statusCode = 502;
          res.setHeader("content-type", "application/json");
          res.end(JSON.stringify({ ok: false, error: "upstream_error", message: "The agent Worker is not running (npm run dev:agent)." }));
        }
      });
    },
  };
}

// Every page is prerendered to ./dist and served as static assets. The only code that runs
// per request is the agent Worker in worker/, which answers /api/*.
export default defineConfig({
  site: "https://davoigneau.com",
  output: "static",
  // "ignore" (the default): pages are built as folders and Cloudflare adds the slash. "always"
  // would make the dev server refuse /api/ask before the forwarder above ever sees it.
  trailingSlash: "ignore",
  compressHTML: true,
  integrations: [react()],
  devToolbar: { enabled: false },
  server: { port: 5173 },
  vite: {
    plugins: [tailwindcss(), serveStaticDirsInDev(), forwardApiInDev()],
    resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  },
});
