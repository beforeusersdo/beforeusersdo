import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { createServer as createHttpServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  addReviewFeedback,
  appendReviewEvidence,
  createReviewSession,
  exportReviewMarkdown,
  markReviewOpened,
  sanitizeString,
  toPublicReviewSession,
  updateReviewItem
} from "@beforeusersdo/core";
import { buildWidgetScript } from "@beforeusersdo/widget";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../..");
const DEFAULT_JSON_BYTES = 2 * 1024 * 1024;
const DEFAULT_EVIDENCE_BYTES = 25 * 1024 * 1024;
const EVIDENCE_TYPES = new Map([
  ["image/png", { kind: "screenshot", extension: ".png" }],
  ["image/jpeg", { kind: "screenshot", extension: ".jpg" }],
  ["image/webp", { kind: "screenshot", extension: ".webp" }],
  ["video/webm", { kind: "video", extension: ".webm" }],
  ["video/mp4", { kind: "video", extension: ".mp4" }],
  ["video/quicktime", { kind: "video", extension: ".mov" }],
  ["audio/webm", { kind: "audio", extension: ".webm" }],
  ["audio/mpeg", { kind: "audio", extension: ".mp3" }],
  ["audio/mp4", { kind: "audio", extension: ".m4a" }],
  ["audio/wav", { kind: "audio", extension: ".wav" }],
  ["audio/ogg", { kind: "audio", extension: ".ogg" }]
]);

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function corsHeaders() {
  return {
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "GET,POST,PATCH,OPTIONS",
    "access-control-allow-headers": "authorization,content-type,x-beforeusersdo-admin-token,x-beforeusersdo-token",
    "access-control-expose-headers": "content-disposition,content-length,content-type",
    "x-content-type-options": "nosniff"
  };
}

function send(res, status, body, headers = {}) {
  const isJson = body !== null && typeof body === "object" && !Buffer.isBuffer(body);
  const payload = status === 204 ? "" : isJson ? JSON.stringify(body, null, 2) : body ?? "";
  res.writeHead(status, {
    ...corsHeaders(),
    "cache-control": "no-store",
    "content-type": isJson ? "application/json; charset=utf-8" : "text/plain; charset=utf-8",
    ...headers
  });
  res.end(payload);
}

async function readBody(req, maxBytes) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) throw new HttpError(413, `Request body exceeds ${maxBytes} bytes`);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function readJsonBody(req, maxBytes) {
  const raw = (await readBody(req, maxBytes)).toString("utf8");
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("body must be an object");
    return parsed;
  } catch (error) {
    throw new HttpError(400, `Invalid JSON: ${error.message}`);
  }
}

function safeId(value, label = "id") {
  const raw = sanitizeString(value, 120);
  const safe = raw.replace(/[^a-z0-9_-]+/gi, "-").replace(/^-+|-+$/g, "");
  if (!safe || safe !== raw) throw new HttpError(400, `Invalid ${label}`);
  return safe;
}

function sessionPath(dataDir, id) {
  return path.join(dataDir, "sessions", `${safeId(id, "session id")}.json`);
}

function evidenceDirectory(dataDir, sessionId) {
  return path.join(dataDir, "evidence", safeId(sessionId, "session id"));
}

async function saveSession(dataDir, session) {
  const target = sessionPath(dataDir, session.id || session.session_id);
  await mkdir(path.dirname(target), { recursive: true });
  const temporary = `${target}.${randomUUID()}.tmp`;
  await writeFile(temporary, `${JSON.stringify(session, null, 2)}\n`, { mode: 0o600 });
  await rename(temporary, target);
}

async function loadSession(dataDir, id) {
  try {
    return JSON.parse(await readFile(sessionPath(dataDir, id), "utf8"));
  } catch (error) {
    if (error?.code === "ENOENT") return null;
    if (error instanceof SyntaxError) throw new HttpError(500, "Stored review session is invalid JSON");
    throw error;
  }
}

function createReviewToken() {
  return `beforeusersdo_review_${randomBytes(32).toString("base64url")}`;
}

function hashToken(value) {
  return createHash("sha256").update(String(value || "")).digest();
}

function tokenMatches(value, expectedHash) {
  const token = sanitizeString(value, 512);
  const expected = sanitizeString(expectedHash, 128);
  if (!token || !/^[a-f0-9]{64}$/i.test(expected)) return false;
  try {
    return timingSafeEqual(hashToken(token), Buffer.from(expected, "hex"));
  } catch {
    return false;
  }
}

function readBearer(req) {
  const authorization = sanitizeString(req.headers.authorization, 1024);
  return authorization.toLowerCase().startsWith("bearer ") ? authorization.slice(7).trim() : "";
}

function readReviewToken(req, url) {
  return sanitizeString(req.headers["x-beforeusersdo-token"] || url.searchParams.get("token"), 512);
}

function hasAdminAccess(req, adminToken) {
  if (!adminToken) return false;
  const supplied = sanitizeString(req.headers["x-beforeusersdo-admin-token"] || readBearer(req), 512);
  if (!supplied) return false;
  return timingSafeEqual(hashToken(supplied), hashToken(adminToken));
}

function requireAdmin(req, adminToken) {
  if (adminToken && !hasAdminAccess(req, adminToken)) throw new HttpError(401, "Admin token is required");
}

function requireReviewAccess(session, req, url, adminToken) {
  if (hasAdminAccess(req, adminToken)) return;
  if (!tokenMatches(readReviewToken(req, url), session?.access?.token_hash)) {
    throw new HttpError(401, "Review token is invalid");
  }
}

function requestBaseUrl(req, options) {
  if (options.publicBaseUrl) return String(options.publicBaseUrl).replace(/\/$/, "");
  const forwardedProto = sanitizeString(req.headers["x-forwarded-proto"], 32).split(",")[0];
  const protocol = forwardedProto === "https" ? "https" : "http";
  const host = sanitizeString(req.headers.host, 300) || `localhost:${options.port || 8788}`;
  return `${protocol}://${host}`;
}

function htmlAttribute(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function installSnippet(baseUrl, sessionId, token) {
  return `<script async src="${htmlAttribute(baseUrl)}/widget.js" data-beforeusersdo-session="${htmlAttribute(sessionId)}" data-beforeusersdo-token="${htmlAttribute(token)}" data-beforeusersdo-api="${htmlAttribute(baseUrl)}"></script>`;
}

function validateTargetUrl(value) {
  const raw = sanitizeString(value, 4096);
  try {
    const parsed = new URL(raw);
    if (!["http:", "https:"].includes(parsed.protocol)) throw new Error("unsupported protocol");
    return parsed.toString();
  } catch {
    throw new HttpError(400, "target_url must be a valid http or https URL");
  }
}

function decodeParts(pathname) {
  try {
    return pathname.split("/").filter(Boolean).map(decodeURIComponent);
  } catch {
    throw new HttpError(400, "Invalid URL path");
  }
}

function evidenceType(contentType, requestedKind) {
  const normalized = sanitizeString(contentType, 120).split(";")[0].toLowerCase();
  const supported = EVIDENCE_TYPES.get(normalized);
  if (!supported) throw new HttpError(415, "Evidence must be a PNG, JPEG, WebP, WebM, MP4, MOV, MP3, M4A, WAV, or OGG file");
  const kind = sanitizeString(requestedKind, 40).toLowerCase() || supported.kind;
  if (!["screenshot", "video", "audio", "file"].includes(kind)) throw new HttpError(400, "Invalid evidence kind");
  if (kind !== "file" && kind !== supported.kind) throw new HttpError(415, "Evidence kind does not match its content type");
  return { contentType: normalized, extension: supported.extension, kind };
}

function downloadName(value, fallback) {
  return sanitizeString(value, 180).replace(/[^a-z0-9._ -]+/gi, "-") || fallback;
}

export function createBeforeUsersDoServer(options = {}) {
  const dataDir = path.resolve(options.dataDir || path.join(process.cwd(), ".beforeusersdo"));
  const adminToken = sanitizeString(options.adminToken || "", 512);
  const maxJsonBytes = Number(options.maxJsonBytes) || DEFAULT_JSON_BYTES;
  const maxEvidenceBytes = Number(options.maxEvidenceBytes) || DEFAULT_EVIDENCE_BYTES;
  const mutationQueues = new Map();

  async function mutateSession(sessionId, callback) {
    const previous = mutationQueues.get(sessionId) || Promise.resolve();
    const operation = previous.catch(() => {}).then(async () => {
      const session = await loadSession(dataDir, sessionId);
      if (!session) throw new HttpError(404, "Review session not found");
      const result = await callback(session);
      await saveSession(dataDir, session);
      return { session, result };
    });
    mutationQueues.set(sessionId, operation);
    try {
      return await operation;
    } finally {
      if (mutationQueues.get(sessionId) === operation) mutationQueues.delete(sessionId);
    }
  }

  return createHttpServer(async (req, res) => {
    try {
      const baseUrl = requestBaseUrl(req, options);
      const url = new URL(req.url || "/", baseUrl);
      const parts = decodeParts(url.pathname);

      if (req.method === "OPTIONS") return send(res, 204, "");
      if (req.method === "GET" && url.pathname === "/healthz") {
        return send(res, 200, { ok: true, service: "beforeusersdo", storage: "local" });
      }
      if (req.method === "GET" && url.pathname === "/favicon.ico") return send(res, 204, "");
      if (req.method === "GET" && url.pathname === "/example") {
        const html = await readFile(path.join(repoRoot, "examples/static/index.html"), "utf8");
        return send(res, 200, html, {
          "content-type": "text/html; charset=utf-8",
          "referrer-policy": "no-referrer",
          "content-security-policy": "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:"
        });
      }
      if (req.method === "GET" && url.pathname === "/widget.js") {
        return send(res, 200, buildWidgetScript(), {
          "content-type": "application/javascript; charset=utf-8",
          "cache-control": "public, max-age=300"
        });
      }
      if (req.method === "GET" && url.pathname === "/api/demo/invoices") {
        return send(res, 503, { error: "Invoice service is temporarily unavailable" });
      }

      if (req.method === "POST" && url.pathname === "/api/reviews") {
        requireAdmin(req, adminToken);
        const body = await readJsonBody(req, maxJsonBytes);
        const targetUrl = validateTargetUrl(body.target_url || body.targetUrl || body.url);
        const session = createReviewSession({ ...body, target_url: targetUrl });
        const token = createReviewToken();
        session.access = { token_hash: hashToken(token).toString("hex"), created_at: new Date().toISOString() };
        await saveSession(dataDir, session);
        const sessionId = session.session_id;
        const encodedId = encodeURIComponent(sessionId);
        const encodedToken = encodeURIComponent(token);
        return send(res, 201, {
          session: toPublicReviewSession(session),
          review_token: token,
          review_url: session.target_url,
          example_url: `${baseUrl}/example?session_id=${encodedId}&token=${encodedToken}`,
          report_url: `${baseUrl}/api/reviews/${encodedId}/report.md?token=${encodedToken}`,
          widget_script: installSnippet(baseUrl, sessionId, token)
        });
      }

      if (parts[0] === "api" && parts[1] === "reviews" && parts[2]) {
        const sessionId = safeId(parts[2], "session id");
        const loaded = await loadSession(dataDir, sessionId);
        if (!loaded) throw new HttpError(404, "Review session not found");
        requireReviewAccess(loaded, req, url, adminToken);

        if (req.method === "GET" && parts.length === 3) {
          return send(res, 200, { session: toPublicReviewSession(loaded) });
        }

        if (req.method === "GET" && parts[3] === "widget" && parts.length === 4) {
          const updated = await mutateSession(sessionId, (session) => markReviewOpened(session));
          return send(res, 200, { session: toPublicReviewSession(updated.session) });
        }

        if (req.method === "GET" && parts[3] === "report.md" && parts.length === 4) {
          return send(res, 200, exportReviewMarkdown(loaded), {
            "content-type": "text/markdown; charset=utf-8",
            "content-disposition": `attachment; filename="beforeusersdo-${sessionId}.md"`
          });
        }

        if (req.method === "POST" && parts[3] === "feedback" && parts.length === 4) {
          const body = await readJsonBody(req, maxJsonBytes);
          const updated = await mutateSession(sessionId, (session) => addReviewFeedback(session, body));
          return send(res, 200, {
            session: toPublicReviewSession(updated.session),
            markdown: exportReviewMarkdown(updated.session)
          });
        }

        if (parts[3] === "items" && parts[4]) {
          const itemId = safeId(parts[4], "item id");
          if (req.method === "PATCH" && parts.length === 5) {
            const body = await readJsonBody(req, maxJsonBytes);
            const updated = await mutateSession(sessionId, (session) => updateReviewItem(session, itemId, body));
            return send(res, 200, { session: toPublicReviewSession(updated.session) });
          }

          if (req.method === "POST" && parts[5] === "evidence" && parts.length === 6) {
            if (!loaded.items?.some((item) => item.id === itemId)) throw new HttpError(404, "Review item not found");
            const mediaType = evidenceType(req.headers["content-type"], url.searchParams.get("kind"));
            const buffer = await readBody(req, maxEvidenceBytes);
            if (!buffer.length) throw new HttpError(400, "Evidence body is empty");
            const evidenceId = `evidence-${randomUUID()}`;
            const directory = evidenceDirectory(dataDir, sessionId);
            const filename = `${evidenceId}${mediaType.extension}`;
            const absolutePath = path.join(directory, filename);
            const relativePath = path.relative(dataDir, absolutePath);
            await mkdir(directory, { recursive: true });
            await writeFile(absolutePath, buffer, { mode: 0o600 });
            try {
              const label = downloadName(url.searchParams.get("label"), `${mediaType.kind} evidence`);
              const updated = await mutateSession(sessionId, (session) =>
                appendReviewEvidence(session, itemId, {
                  id: evidenceId,
                  kind: mediaType.kind,
                  label,
                  content_type: mediaType.contentType,
                  size: buffer.length,
                  storage_path: relativePath,
                  created_at: new Date().toISOString()
                })
              );
              const publicSession = toPublicReviewSession(updated.session);
              return send(res, 201, {
                evidence: publicSession.items
                  .flatMap((item) => item.evidence || [])
                  .find((entry) => entry.id === evidenceId),
                session: publicSession
              });
            } catch (error) {
              await unlink(absolutePath).catch(() => {});
              throw error;
            }
          }
        }

        if (req.method === "GET" && parts[3] === "evidence" && parts[4] && parts.length === 5) {
          const evidenceId = safeId(parts[4], "evidence id");
          const evidence = loaded.items
            ?.flatMap((item) => item.evidence || [])
            .find((entry) => entry.id === evidenceId);
          if (!evidence?.storage_path) throw new HttpError(404, "Evidence not found");
          const absolutePath = path.resolve(dataDir, evidence.storage_path);
          if (!absolutePath.startsWith(`${dataDir}${path.sep}`)) throw new HttpError(400, "Invalid evidence path");
          const filename = downloadName(evidence.label, `${evidence.id}${path.extname(absolutePath)}`);
          let buffer;
          try {
            buffer = await readFile(absolutePath);
          } catch (error) {
            if (error?.code === "ENOENT") throw new HttpError(404, "Evidence not found");
            throw error;
          }
          res.writeHead(200, {
            ...corsHeaders(),
            "cache-control": "private, no-store",
            "content-type": evidence.content_type || "application/octet-stream",
            "content-length": buffer.length,
            "content-disposition": `attachment; filename="${filename.replace(/"/g, "-")}"`
          });
          res.end(buffer);
          return;
        }
      }

      return send(res, 404, { error: "Not found" });
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 500;
      if (status === 500 && typeof options.onError === "function") options.onError(error);
      return send(res, status, { error: error instanceof HttpError ? error.message : "Internal server error" });
    }
  });
}
