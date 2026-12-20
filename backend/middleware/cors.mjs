import cors from "cors";

const isLoopback = (hostname) => ["localhost", "127.0.0.1", "[::1]"].includes(hostname.toLowerCase());

function normalizeOrigin(value, environment) {
  const candidate = value.trim();
  let url;
  try {
    url = new URL(candidate);
  } catch {
    throw new Error(`CORS_ORIGINS contains an invalid origin: ${candidate}`);
  }
  const normalized = candidate.replace(/\/$/, "");
  if (
    url.origin !== normalized
    || url.username
    || url.password
    || url.search
    || url.hash
    || url.pathname !== "/"
    || (url.protocol !== "https:" && !(environment !== "production" && url.protocol === "http:" && isLoopback(url.hostname)))
  ) {
    throw new Error(`CORS_ORIGINS must contain only HTTPS origins (HTTP is allowed for localhost in development): ${candidate}`);
  }
  return url.origin;
}

export function getCorsOrigins(origins = process.env.CORS_ORIGINS, environment = process.env.NODE_ENV) {
  const allowed = new Set(
    String(origins || "").split(",").map((origin) => origin.trim()).filter(Boolean)
      .map((origin) => normalizeOrigin(origin, environment)),
  );
  if (environment !== "production") {
    for (let port = 5173; port <= 5180; port += 1) {
      allowed.add(`http://localhost:${port}`);
      allowed.add(`http://127.0.0.1:${port}`);
      allowed.add(`http://[::1]:${port}`);
    }
  }
  return allowed;
}

export function createCorsMiddleware(options = {}) {
  const allowedOrigins = getCorsOrigins(options.origins, options.environment);
  return cors({
    origin(origin, callback) {
      if (!origin) return callback(null, false);
      return callback(null, allowedOrigins.has(origin));
    },
    credentials: true,
    methods: ["GET", "HEAD", "POST", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type"],
    maxAge: 600,
  });
}
