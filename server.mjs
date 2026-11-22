import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { GET as calendarConfig } from "./api/calendar-config.js";

const root = fileURLToPath(new URL(".", import.meta.url));
const port = Number(process.env.PORT) || 8765;
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".json": "application/json; charset=utf-8",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
};

const rootPrefix = root.endsWith(sep) ? root : root + sep;

createServer(async (req, res) => {
  const url = new URL(req.url || "/", "http://127.0.0.1");
  if (url.pathname === "/api/calendar-config") {
    const response = await calendarConfig();
    res.writeHead(response.status, {
      "content-type": response.headers.get("content-type") || "application/json; charset=utf-8",
      "cache-control": response.headers.get("cache-control") || "private, no-store",
    });
    res.end(Buffer.from(await response.arrayBuffer()));
    return;
  }

  const ics = /^\/gcal-ics\/([A-Za-z0-9%._@+-]+\/(?:private-[0-9a-f]+|public)\/basic\.ics)$/i.exec(req.url || "");
  if (ics) {
    try {
      const upstream = await fetch(`https://calendar.google.com/calendar/ical/${ics[1]}`, { redirect: "error" });
      res.writeHead(upstream.status, {
        "content-type": upstream.headers.get("content-type") || "text/calendar; charset=utf-8",
        "cache-control": "no-store",
      });
      res.end(Buffer.from(await upstream.arrayBuffer()));
    } catch {
      res.writeHead(502);
      res.end();
    }
    return;
  }

  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    res.writeHead(400);
    res.end();
    return;
  }
  if (pathname.endsWith("/")) pathname += "index.html";
  const file = normalize(join(root, pathname));
  if (file !== root && !file.startsWith(rootPrefix)) {
    res.writeHead(403);
    res.end();
    return;
  }
  try {
    const body = await readFile(file);
    res.writeHead(200, {
      "content-type": types[extname(file)] || "application/octet-stream",
      "cache-control": "no-store",
    });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end("Not found");
  }
}).listen(port, "127.0.0.1", () => {
  console.log(`Planify at http://127.0.0.1:${port}`);
});
