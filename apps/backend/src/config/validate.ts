export function validateEnvironment(env: NodeJS.ProcessEnv) {
  const production = env.NODE_ENV === "production";
  const invalid = new Set<string>();
  for (const key of ["MYSQL_PORT", "REDIS_PORT", "SMTP_PORT"]) {
    const raw = env[key];
    if (raw && (!/^\d+$/.test(raw) || +raw < 1 || +raw > 65535))
      invalid.add(key);
  }
  if (production) {
    for (const key of [
      "MYSQL_PASSWORD",
      "REDIS_PASSWORD",
      "SMTP_HOST",
      "SMTP_FROM",
      "OTP_SECRET",
      "PUBLIC_ORIGIN",
    ]) {
      if (!env[key]?.trim()) invalid.add(key);
    }
    if ((env.OTP_SECRET?.trim().length ?? 0) < 32) invalid.add("OTP_SECRET");
    if (Number(env.SMTP_PORT) === 1025) invalid.add("SMTP_PORT");
    for (const [a, b] of [
      ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"],
      ["SMTP_USER", "SMTP_PASSWORD"],
    ]) {
      if (Boolean(env[a]?.trim()) !== Boolean(env[b]?.trim()))
        invalid.add(a + " and " + b);
    }
    if (
      env.TRUST_PROXY &&
      !["loopback", "off", "one-hop"].includes(env.TRUST_PROXY)
    )
      invalid.add("TRUST_PROXY");
  }
  const origin = env.PUBLIC_ORIGIN || "http://127.0.0.1:5173";
  try {
    const url = new URL(origin);
    if (
      url.origin !== origin ||
      !(production ? ["https:"] : ["http:", "https:"]).includes(url.protocol)
    )
      invalid.add("PUBLIC_ORIGIN");
  } catch {
    invalid.add("PUBLIC_ORIGIN");
  }
  if (invalid.size)
    throw new Error("Invalid or missing settings: " + [...invalid].join(", "));
  return origin;
}
