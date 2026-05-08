const DEFAULT_DOMAIN_REGEXES = [
  /^https?:\/\/([^.]+\.)*(holistichealervedika\.com|onrender\.com|vercel\.app|studlyf\.in)(:\d+)?$/i,
  /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i,
];

function splitValues(value) {
  return String(value || "")
    .split(/[\s,]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeUrlOrigin(value) {
  try {
    const parsed = new URL(value);
    if (!/^https?:$/.test(parsed.protocol)) {
      return null;
    }
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return null;
  }
}

function wildcardTokenToRegex(token) {
  const cleaned = token.trim().replace(/\/+$/, "");
  if (!cleaned) {
    return null;
  }

  const withoutScheme = cleaned.replace(/^https?:\/\//i, "");
  const hostPart = withoutScheme.replace(/^\*\./, "").replace(/^\./, "");

  if (!hostPart) {
    return null;
  }

  if (hostPart === "localhost" || hostPart === "127.0.0.1") {
    return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i;
  }

  const escapedHost = escapeRegex(hostPart);
  return new RegExp(`^https?:\/\/([^.]+\.)*${escapedHost}(?::\\d+)?$`, "i");
}

function createCorsPolicy(env = process.env) {
  const exactOrigins = new Set([
    "http://localhost:3000",
    "http://localhost:80",
    "http://localhost:5173",
    "http://localhost:8000",
    "http://127.0.0.1:3000",
    "http://127.0.0.1:80",
    "http://127.0.0.1:5173",
    "http://127.0.0.1:8000",
  ]);

  const regexes = [...DEFAULT_DOMAIN_REGEXES];
  const originTokens = [
    ...splitValues(env.FRONTEND_URL),
    ...splitValues(env.ADDITIONAL_CORS_ORIGINS),
  ];

  for (const token of originTokens) {
    if (!token) {
      continue;
    }

    const hasWildcard = token.includes("*") || token.startsWith(".");
    if (hasWildcard) {
      const wildcardRegex = wildcardTokenToRegex(token);
      if (wildcardRegex) {
        regexes.push(wildcardRegex);
      }
      continue;
    }

    const exactOrigin = normalizeUrlOrigin(token);
    if (exactOrigin) {
      exactOrigins.add(exactOrigin);
      continue;
    }

    const fallbackRegex = wildcardTokenToRegex(token);
    if (fallbackRegex) {
      regexes.push(fallbackRegex);
    }
  }

  if (env.ALLOW_ORIGIN_REGEX) {
    try {
      regexes.unshift(new RegExp(env.ALLOW_ORIGIN_REGEX, "i"));
    } catch (error) {
      throw new Error(`Invalid ALLOW_ORIGIN_REGEX: ${error.message}`);
    }
  }

  const uniqueRegexes = [];
  const seenRegex = new Set();
  for (const regex of regexes) {
    const key = regex.toString();
    if (!seenRegex.has(key)) {
      seenRegex.add(key);
      uniqueRegexes.push(regex);
    }
  }

  return {
    exactOrigins: [...exactOrigins],
    regexes: uniqueRegexes,
  };
}

function isAllowedOrigin(origin, policy) {
  if (!origin) {
    return true;
  }

  if (policy.exactOrigins.includes(origin)) {
    return true;
  }

  return policy.regexes.some((regex) => regex.test(origin));
}

function buildCorsOptions(policy) {
  return {
    origin(origin, callback) {
      if (!origin) {
        return callback(null, true);
      }

      if (isAllowedOrigin(origin, policy)) {
        return callback(null, true);
      }

      return callback(new Error(`CORS blocked for origin: ${origin}`));
    },
    credentials: false,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Admin-Email"],
  };
}

module.exports = {
  splitValues,
  escapeRegex,
  normalizeUrlOrigin,
  wildcardTokenToRegex,
  createCorsPolicy,
  isAllowedOrigin,
  buildCorsOptions,
};
