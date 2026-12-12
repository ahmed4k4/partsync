import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createApiServer } from "../index.js";

const CLIENT_ORIGIN = "http://localhost:5173";

async function withServer(run) {
  const server = createApiServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;
  try {
    await run(baseUrl);
  } finally {
    server.close();
    await once(server, "close");
  }
}

test("backend health endpoint returns service metadata", async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/health`);
    const payload = await response.json();
    assert.equal(response.status, 200);
    assert.equal(payload.ok, true);
    assert.equal(payload.service, "partsync-api");
  });
});

test("AI config route is exposed by the independent backend", async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/ai/config`, {
      headers: { Origin: CLIENT_ORIGIN },
    });
    const payload = await response.json();
    assert.equal(response.status, 200);
    assert.equal(typeof payload.gemini, "boolean");
    assert.equal(
      response.headers.get("access-control-allow-origin"),
      CLIENT_ORIGIN,
    );
  });
});

test("auth health route accepts the configured client origin", async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/auth/health`, {
      headers: { Origin: CLIENT_ORIGIN },
    });
    const payload = await response.json();
    assert.equal(response.status, 200);
    assert.equal(payload.release, "1.2.1");
    assert.equal(
      response.headers.get("access-control-allow-origin"),
      CLIENT_ORIGIN,
    );
  });
});

test("backend rejects untrusted browser origins", async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/auth/health`, {
      headers: { Origin: "https://untrusted.example" },
    });
    assert.equal(response.status, 403);
  });
});

test("unknown API paths return JSON 404 instead of the SPA html", async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/unknown`);
    const payload = await response.json();
    assert.equal(response.status, 404);
    assert.equal(payload.error, "API route not found.");
  });
});

test("signup endpoint validates payload through the standalone Node adapter", async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/auth/signup`, {
      method: "POST",
      headers: {
        Origin: CLIENT_ORIGIN,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ username: "ab", password: "valid-pass-123" }),
    });
    const payload = await response.json();
    assert.equal(response.status, 400);
    assert.match(payload.error, /اسم المستخدم/);
  });
});

test("backend rejects oversized authentication request bodies", async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { Origin: CLIENT_ORIGIN, "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "valid.user",
        password: "x".repeat(9 * 1024),
      }),
    });
    assert.equal(response.status, 413);
  });
});
