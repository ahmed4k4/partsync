// TEAM P01 | STEP P01-007 | Review this file, then remove this marker only.
import http from "node:http";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { once } from "node:events";
import signupHandler from "./api/auth/signup.js";
import loginHandler from "./api/auth/login.js";
import authHealthHandler from "./api/auth/health.js";
import aiHandler from "./api/ai/[...path].js";

const PORT = Number(process.env.PORT || 3001);
const HOST = process.env.HOST || "0.0.0.0";
const MAX_BODY_BYTES = 2 * 1024 * 1024;
const DEFAULT_ORIGINS = [
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:4173",
  "http://127.0.0.1:4173",
];

function allowedOrigins() {
  const configured = [process.env.CLIENT_ORIGIN, process.env.CLIENT_ORIGINS]
    .filter(Boolean)
    .flatMap((entry) => String(entry).split(","))
    .map((entry) => entry.trim().replace(/\/$/, ""))
    .filter(Boolean);
  return new Set(configured.length ? configured : DEFAULT_ORIGINS);
}

function sendJson(res, status, payload, extraHeaders = {}) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    ...extraHeaders,
  });
  res.end(JSON.stringify(payload));
}

function responseCorsHeaders(origin) {
  if (!origin) return { Vary: "Origin" };
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type, Accept",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

async function readBody(req, maxBytes) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) {
      const error = new Error("Request body is too large.");
      error.statusCode = 413;
      throw error;
    }
    chunks.push(Buffer.from(chunk));
  }
  return chunks.length ? Buffer.concat(chunks) : undefined;
}

async function toWebRequest(req, body, origin) {
  const headers = new Headers();
  for (const [name, value] of Object.entries(req.headers)) {
    if (
      value === undefined ||
      name.toLowerCase() === "host" ||
      name.toLowerCase() === "connection"
    )
      continue;
    headers.set(name, Array.isArray(value) ? value.join(", ") : String(value));
  }
  const base = origin || `http://${req.headers.host || `127.0.0.1:${PORT}`}`;
  const url = new URL(req.url || "/", base);
  const method = String(req.method || "GET").toUpperCase();
  return new Request(url, {
    method,
    headers,
    ...(body && method !== "GET" && method !== "HEAD"
      ? { body, duplex: "half" }
      : {}),
  });
}

async function pipeWebResponse(webResponse, res, corsHeaders = {}) {
  const headers = {};
  webResponse.headers.forEach((value, key) => {
    if (
      !["connection", "transfer-encoding", "content-length"].includes(
        key.toLowerCase(),
      )
    )
      headers[key] = value;
  });
  res.writeHead(webResponse.status, { ...headers, ...corsHeaders });
  if (!webResponse.body) {
    res.end();
    return;
  }
  try {
    for await (const chunk of webResponse.body) {
      if (!res.write(Buffer.from(chunk))) await once(res, "drain");
    }
    res.end();
  } catch (error) {
    console.error(
      "[partsync API] response stream failed:",
      error?.message || "unknown error",
    );
    if (!res.headersSent)
      sendJson(
        res,
        502,
        { error: "The backend could not finish the response." },
        corsHeaders,
      );
    else res.destroy(error instanceof Error ? error : undefined);
  }
}

function matchHandler(pathname) {
  const path = pathname.replace(/\/$/, "") || "/";
  if (path === "/api/auth/signup") return signupHandler;
  if (path === "/api/auth/login") return loginHandler;
  if (path === "/api/auth/health") return authHealthHandler;
  if (path === "/api/ai" || path.startsWith("/api/ai/")) return aiHandler;
  return null;
}

export function createApiServer() {
  const origins = allowedOrigins();
  return http.createServer(async (req, res) => {
    const incomingOrigin =
      typeof req.headers.origin === "string"
        ? req.headers.origin.replace(/\/$/, "")
        : "";
    if (incomingOrigin && !origins.has(incomingOrigin)) {
      sendJson(res, 403, {
        error: "Origin is not allowed by the partsync backend.",
      });
      return;
    }
    const corsHeaders = responseCorsHeaders(incomingOrigin);
    const pathname = new URL(
      req.url || "/",
      `http://${req.headers.host || `127.0.0.1:${PORT}`}`,
    ).pathname;

    if (req.method === "OPTIONS") {
      res.writeHead(204, { ...corsHeaders, "Cache-Control": "no-store" });
      res.end();
      return;
    }

    if (pathname === "/api/health") {
      sendJson(
        res,
        200,
        {
          ok: true,
          service: "partsync-api",
          release: "1.2.1",
          uptimeSeconds: Math.round(process.uptime()),
          timestamp: new Date().toISOString(),
        },
        corsHeaders,
      );
      return;
    }

    const handler = matchHandler(pathname);
    if (!handler) {
      sendJson(res, 404, { error: "API route not found." }, corsHeaders);
      return;
    }

    try {
      const maxBytes = pathname.startsWith("/api/auth/")
        ? 8 * 1024
        : MAX_BODY_BYTES;
      const body = await readBody(req, maxBytes);
      // Keep the frontend's verified origin as the Web Request origin. Auth
      // handlers compare Origin with Request.url to reject foreign websites.
      const request = await toWebRequest(
        req,
        body,
        incomingOrigin || undefined,
      );
      const webResponse = await handler.fetch(request);
      await pipeWebResponse(webResponse, res, corsHeaders);
    } catch (error) {
      const status = Number(error?.statusCode) === 413 ? 413 : 500;
      console.error(
        "[partsync API] request failed:",
        error?.message || "unknown error",
      );
      sendJson(
        res,
        status,
        {
          error:
            status === 413
              ? "Request body is too large."
              : "An unexpected backend error occurred.",
        },
        corsHeaders,
      );
    }
  });
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  const server = createApiServer();
  server.listen(PORT, HOST, () => {
    console.log(`[partsync API] listening on http://${HOST}:${PORT}`);
    console.log(
      `[partsync API] allowed frontend origins: ${[...allowedOrigins()].join(", ")}`,
    );
  });
  const shutdown = (signal) => {
    console.log(`[partsync API] ${signal}: shutting down`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}
