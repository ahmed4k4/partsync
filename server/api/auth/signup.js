import {
  readSupabaseConfig,
  supabaseApiKeyHeaders,
} from "../../lib/supabaseEnv.js";
const USERNAME_PATTERN = /^[a-z0-9][a-z0-9_.-]{2,23}$/;
const MAX_BODY_BYTES = 8 * 1024;
const localAttempts = new Map();
function json(status, payload) {
  return Response.json(payload, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
function isDuplicate(message) {
  return /already.*registered|already.*exists|duplicate key|user already|email_exists/i.test(
    message,
  );
}
function getUpstreamMessage(value) {
  return [
    value.code,
    value.error_code,
    value.error,
    value.msg,
    value.message,
    value.error_description,
  ]
    .filter((part) => typeof part === "string")
    .join(" ")
    .slice(0, 700);
}
async function fetchJson(url, init, timeoutMs) {
  const response = await fetch(url, {
    ...init,
    signal: AbortSignal.timeout(timeoutMs),
  });
  const body = await response.json().catch(() => ({}));
  return { response, body };
}
function asRecord(value) {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value
    : {};
}
function checkLocalRateLimit(ip) {
  const now = Date.now();
  const windowStart = now - 60 * 60 * 1000;
  const attempts = (localAttempts.get(ip) ?? []).filter(
    (time) => time > windowStart,
  );
  if (attempts.length >= 5) {
    localAttempts.set(ip, attempts);
    return false;
  }
  attempts.push(now);
  localAttempts.set(ip, attempts);

  if (localAttempts.size > 2_000) {
    for (const [key, values] of localAttempts) {
      const fresh = values.filter((time) => time > windowStart);
      if (fresh.length) localAttempts.set(key, fresh);
      else localAttempts.delete(key);
    }
  }
  return true;
}
async function handleSignup(request) {
  const url = new URL(request.url);
  if (request.method !== "POST")
    return json(405, { code: "method_not_allowed", error: "Method not allowed." });
  const origin = request.headers.get("origin");
  if (origin) {
    try {
      if (new URL(origin).origin !== url.origin)
        return json(403, { code: "cross_origin", error: "Cross-origin requests are not allowed." });
    } catch {
      return json(403, { code: "cross_origin", error: "Invalid request origin." });
    }
  }
  if (
    !(request.headers.get("content-type") ?? "")
      .toLowerCase()
      .includes("application/json")
  ) {
    return json(415, { code: "unsupported_media_type", error: "Content-Type must be application/json." });
  }
  const length = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(length) && length > MAX_BODY_BYTES)
    return json(413, { code: "payload_too_large", error: "Request is too large." });
  let body;
  try {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES)
      return json(413, { code: "payload_too_large", error: "Request is too large." });
    body = JSON.parse(raw);
  } catch {
    return json(400, { code: "invalid_json", error: "Invalid JSON." });
  }
  const username =
    typeof body.username === "string" ? body.username.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (!USERNAME_PATTERN.test(username)) {
    return json(400, {
      code: "invalid_username",
      error:
        "Username must be 3-24 characters: English letters or digits, and . _ - are allowed.",
    });
  }
  if (password.length < 8 || password.length > 72) {
    return json(400, { code: "invalid_password", error: "Password must be 8-72 characters." });
  }
  const { url: supabaseUrl, publishableKey, secretKey } = readSupabaseConfig();
  if (!supabaseUrl || !secretKey || !publishableKey) {
    return json(503, {
      code: "auth_not_configured",
      error:
        "Supabase is not configured. Set SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and SUPABASE_SECRET_KEY on the server.",
    });
  }
  const forwarded = (
    request.headers.get("x-vercel-forwarded-for") ??
    request.headers.get("x-forwarded-for")
  )
    ?.split(",")[0]
    ?.trim();
  const clientIp =
    forwarded || request.headers.get("x-real-ip") || "unknown-client";
  if (!checkLocalRateLimit(clientIp))
    return json(429, {
      code: "rate_limited",
      error: "Too many accounts created from this connection. Try again in an hour.",
    });

  const requestId = crypto.randomUUID();
  const startedAt = Date.now();
  const logStage = (stage, details = {}) => {
    console.info("[auth signup]", {
      requestId,
      stage,
      elapsedMs: Date.now() - startedAt,
      ...details,
    });
  };
  const email = `${username}@accounts.nexus.invalid`;
  const adminUrl = `${supabaseUrl}/auth/v1/admin/users`;
  let createStatus = 0;
  let createMessage = "";
  logStage("create_user_started");
  try {
    const created = await fetchJson(
      adminUrl,
      {
        method: "POST",
        headers: {
          ...supabaseApiKeyHeaders(secretKey),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email,
          password,
          email_confirm: true,
          user_metadata: { username, login_method: "username_password" },
        }),
      },
      12_000,
    );
    createStatus = created.response.status;
    logStage("create_user_finished", { status: createStatus });
    createMessage = getUpstreamMessage(asRecord(created.body));
    if (!created.response.ok && !isDuplicate(createMessage)) {
      console.error("[auth signup] Admin REST createUser failed:", {
        status: createStatus,
        message: createMessage,
      });
      const weakPassword = /weak_password|password.*(weak|short)|should be at least/i.test(
        createMessage,
      );
      const code =
        createStatus === 401 || createStatus === 403
          ? "auth_not_configured"
          : createStatus === 404
            ? "auth_not_configured"
            : createStatus === 429
              ? "upstream_busy"
              : weakPassword
                ? "weak_password"
                : "upstream_error";
      const message =
        code === "auth_not_configured"
          ? "The Supabase server key or project URL is wrong. Check SUPABASE_SECRET_KEY and SUPABASE_URL."
          : code === "upstream_busy"
            ? "The accounts service is busy. Try again shortly."
            : code === "weak_password"
              ? "That password is too weak. Use at least 8 characters."
              : "Supabase could not create the account. Check the partsync API logs.";
      return json(
        createStatus >= 500 ? 502 : createStatus === 429 ? 429 : 400,
        { code, error: message },
      );
    }
  } catch (error) {
    console.error(
      "[auth signup] Admin REST request timed out/failed:",
      error instanceof Error ? error.message : error,
    );
    logStage("create_user_timeout");
    return json(504, {
      requestId,
      stage: "create_user",
      code: "create_timeout",
      error:
        "The accounts service timed out. The account may already exist - try signing in with the same details before retrying.",
    });
  }

  try {
    const login = await fetchJson(
      `${supabaseUrl}/auth/v1/token?grant_type=password`,
      {
        method: "POST",
        headers: {
          ...supabaseApiKeyHeaders(publishableKey),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ email, password }),
      },
      10_000,
    );
    if (!login.response.ok) {
      const message = getUpstreamMessage(asRecord(login.body));
      console.error("[auth signup] post-create password grant failed:", {
        status: login.response.status,
        message,
        createStatus,
      });
      if (isDuplicate(createMessage) && login.response.status === 400) {
        return json(409, {
          code: "username_taken",
          error: "That username is already taken, and the password does not match it.",
        });
      }
      logStage("session_rejected", {
        status: login.response.status,
        createStatus,
      });
      return json(login.response.status === 400 ? 409 : 502, {
        requestId,
        stage: "create_session",
        code: login.response.status === 400 ? "username_taken" : "session_failed",
        error:
          login.response.status === 400
            ? "The account exists but Supabase rejected those credentials. Try signing in."
            : "The account was created but the session could not be opened. Retry with the same details.",
      });
    }
    const session = asRecord(login.body);
    if (
      typeof session.access_token !== "string" ||
      typeof session.refresh_token !== "string"
    ) {
      return json(502, {
        code: "session_failed",
        error:
          "The account was created but Supabase did not return a valid session. Try signing in.",
      });
    }
    logStage("completed", { createStatus });
    return json(201, {
      ok: true,
      requestId,
      user: session.user ?? { username },
      session: {
        access_token: session.access_token,
        refresh_token: session.refresh_token,
      },
    });
  } catch (error) {
    console.error(
      "[auth signup] password grant timed out/failed:",
      error instanceof Error ? error.message : error,
    );
    logStage("session_timeout", { createStatus });
    return json(504, {
      requestId,
      stage: "create_session",
      code: "session_timeout",
      error:
        "The account was created but opening the session timed out. Do not create another account - sign in with the same details.",
    });
  }
}

export default {
  async fetch(request) {
    try {
      return await handleSignup(request);
    } catch (error) {
      console.error("[auth signup] Unhandled signup failure:", error);
      return json(500, {
        code: "unexpected",
        error:
          "Something went wrong while creating the account. Check the partsync API logs.",
      });
    }
  },
};
