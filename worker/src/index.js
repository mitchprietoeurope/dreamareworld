// Dream Archive — protected records 047, 037 and 075.
// Never commit the keys or protected story text. Both are stored as Worker secrets.
const ALLOWED_ORIGINS = new Set([
  "https://dreamareworld.com",
  "https://www.dreamareworld.com",
  "https://mitchprietoeurope.github.io"
]);

function corsHeaders(origin) {
  const h = new Headers({
    "Cache-Control": "no-store",
    "Content-Type": "application/json; charset=utf-8",
    "Vary": "Origin"
  });
  if (ALLOWED_ORIGINS.has(origin)) {
    h.set("Access-Control-Allow-Origin", origin);
    h.set("Access-Control-Allow-Methods", "POST, OPTIONS");
    h.set("Access-Control-Allow-Headers", "Content-Type");
    h.set("Access-Control-Max-Age", "600");
  }
  return h;
}
function json(body, status, origin) {
  return new Response(JSON.stringify(body), {status, headers: corsHeaders(origin)});
}
// Aggregate outcomes only; never save submitted keys, personal data or recovered prose.
function trackRecovery(env, record, outcome) {
  try {
    env.ARCHIVE_ANALYTICS?.writeDataPoint({
      blobs: [record, outcome], doubles: [1], indexes: [record]
    });
  } catch {
    // Metrics are best-effort and must not interrupt the archive.
  }
}
function normalizeKey(key) {
  return key.trim().replace(/\s+/g, " ").toUpperCase();
}
async function matchingKey(supplied, expected) {
  const encoder = new TextEncoder();
  const hash = async s => new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(s)));
  const [a, b] = await Promise.all([hash(supplied), hash(expected)]);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}
function recoverRecord(env, record) {
  // 047 remains compatible with its original two-part secrets.
  const partCount = record === "037" ? 6 : 2;
  const parts = [];
  for (let i = 1; i <= partCount; i++) {
    const raw = env[`RECORD_${record}_PART_${i}`];
    if (!raw) throw Error("Missing archive fragment");
    const part = JSON.parse(raw.replace(/^\uFEFF/, "").trim());
    if (!Array.isArray(part.paragraphs) || !part.paragraphs.every(x => typeof x === "string")) {
      throw Error("Invalid archive fragment");
    }
    parts.push(part);
  }
  const paragraphs = parts.flatMap(part => part.paragraphs);
  const title = parts[0].title;
  const archivistNote = parts.at(-1).archivistNote;
  if (typeof title !== "string" || !Array.isArray(archivistNote) ||
      !archivistNote.every(x => typeof x === "string")) {
    throw Error("Invalid archive entry");
  }
  return {record, title, paragraphs, archivistNote};
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const url = new URL(request.url);
    if (!ALLOWED_ORIGINS.has(origin)) return json({error: "Origin not allowed."}, 403, origin);
    if (request.method === "OPTIONS") {
      if (url.pathname !== "/recover") return json({error: "Not found."}, 404, origin);
      return new Response(null, {status: 204, headers: corsHeaders(origin)});
    }
    if (url.pathname !== "/recover" || request.method !== "POST") {
      return json({error: "Not found."}, 404, origin);
    }
    // Keep Record 047 available even if 037 secrets have not yet been uploaded.
    if (!env.RECOVERY_KEY_047 || !env.RECORD_047_PART_1 || !env.RECORD_047_PART_2 ||
        !env.PER_IP_LIMIT || !env.GLOBAL_LIMIT) {
      trackRecovery(env, "unknown", "unavailable");
      return json({error: "Archive is not configured."}, 503, origin);
    }
    const ip = request.headers.get("CF-Connecting-IP") || "unknown";
    const [local, global] = await Promise.all([
      env.PER_IP_LIMIT.limit({key: "dream-archive:" + ip}),
      env.GLOBAL_LIMIT.limit({key: "dream-archive:all"})
    ]);
    if (!local.success || !global.success) {
      trackRecovery(env, "unknown", "rate_limited");
      return json({error: "Too many attempts. Please return later."}, 429, origin);
    }
    const size = Number(request.headers.get("Content-Length") || "0");
    if (size > 1024) {
      trackRecovery(env, "unknown", "invalid_request");
      return json({error: "Invalid request."}, 400, origin);
    }
    let payload;
    try {
      const raw = await request.text();
      if (raw.length > 1024) throw Error("Too large");
      payload = JSON.parse(raw);
    } catch {
      trackRecovery(env, "unknown", "invalid_request");
      return json({error: "Invalid request."}, 400, origin);
    }
    if (!payload || typeof payload.key !== "string" ||
        payload.key.length > 64 || !/^[a-zA-Z0-9 ]+$/.test(payload.key.trim()) ||
        (payload.record && payload.record !== "047" && payload.record !== "037" && payload.record !== "075")) {
      trackRecovery(env, "unknown", "invalid_request");
      return json({error: "Invalid request."}, 400, origin);
    }
    const supplied = normalizeKey(payload.key);
    // Evaluate the configured entries; no public catalogue and no secret in GitHub or browser JS.
    const expected047 = normalizeKey(env.RECOVERY_KEY_047);
    const match047 = /^\d{4}$/.test(supplied) && await matchingKey(supplied, expected047);
    const match037 = env.RECOVERY_KEY_037
      ? await matchingKey(supplied, normalizeKey(env.RECOVERY_KEY_037))
      : false;
    const match075 = env.RECOVERY_KEY_075
      ? await matchingKey(supplied, normalizeKey(env.RECOVERY_KEY_075))
      : false;
    const record = match047 ? "047" : match037 ? "037" : match075 ? "075" : null;
    if (!record || (payload.record && payload.record !== record)) {
      trackRecovery(env, "unknown", "wrong_key");
      return json({error: "Recovery key not recognized."}, 401, origin);
    }
    let recovered;
    try {
      recovered = recoverRecord(env, record);
    } catch {
      trackRecovery(env, record, "unavailable");
      return json({error: "Archive record unavailable."}, 503, origin);
    }
    trackRecovery(env, record, "success");
    return json(recovered, 200, origin);
  }
};
