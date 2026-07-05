import { createServer as createHttpServer } from "node:http";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { addReviewFeedback, createReviewSession, exportReviewMarkdown, updateReviewItem } from "../core/index.js";
import { buildWidgetScript } from "../widget/index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../..");

function send(res, status, body, headers = {}) {
  const payload = typeof body === "string" ? body : JSON.stringify(body, null, 2);
  res.writeHead(status, {
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "GET,POST,PATCH,OPTIONS",
    "access-control-allow-headers": "content-type",
    "content-type": typeof body === "string" ? "text/plain; charset=utf-8" : "application/json; charset=utf-8",
    ...headers
  });
  res.end(payload);
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString("utf8");
  if (!raw) return {};
  return JSON.parse(raw);
}

function sessionPath(dataDir, id) {
  const safeId = String(id || "").replace(/[^a-z0-9_-]+/gi, "-");
  return path.join(dataDir, `${safeId}.json`);
}

async function saveSession(dataDir, session) {
  await mkdir(dataDir, { recursive: true });
  await writeFile(sessionPath(dataDir, session.id), JSON.stringify(session, null, 2));
}

async function loadSession(dataDir, id) {
  try {
    return JSON.parse(await readFile(sessionPath(dataDir, id), "utf8"));
  } catch {
    return null;
  }
}

async function serveExample(res, url) {
  const html = await readFile(path.join(repoRoot, "examples/static/index.html"), "utf8");
  send(res, 200, html.replaceAll("__SESSION_ID__", url.searchParams.get("session_id") || ""), {
    "content-type": "text/html; charset=utf-8"
  });
}

export function createBeforeUsersDoServer(options = {}) {
  const dataDir = options.dataDir || path.join(process.cwd(), ".beforeusersdo/sessions");

  return createHttpServer(async (req, res) => {
    try {
      const url = new URL(req.url || "/", "http://localhost");
      const parts = url.pathname.split("/").filter(Boolean);

      if (req.method === "OPTIONS") return send(res, 204, "");
      if (req.method === "GET" && url.pathname === "/healthz") return send(res, 200, { ok: true });
      if (req.method === "GET" && url.pathname === "/example") return serveExample(res, url);

      if (req.method === "GET" && url.pathname === "/widget.js") {
        const sessionId = url.searchParams.get("session_id") || url.searchParams.get("sessionId") || "";
        const session = sessionId ? await loadSession(dataDir, sessionId) : null;
        const itemId =
          url.searchParams.get("item_id") ||
          url.searchParams.get("itemId") ||
          session?.items?.[0]?.id ||
          "freestyle";
        return send(res, 200, buildWidgetScript({ sessionId, itemId }), {
          "content-type": "application/javascript; charset=utf-8"
        });
      }

      if (req.method === "POST" && url.pathname === "/api/reviews") {
        const body = await readBody(req);
        const session = createReviewSession(body);
        await saveSession(dataDir, session);
        const firstItemId = session.items?.[0]?.id || "freestyle";
        return send(res, 201, {
          session,
          review_url: `/example?session_id=${encodeURIComponent(session.id)}`,
          widget_script: `<script src="http://localhost:${options.port || 8788}/widget.js?session_id=${encodeURIComponent(session.id)}&item_id=${encodeURIComponent(firstItemId)}"></script>`
        });
      }

      if (parts[0] === "api" && parts[1] === "reviews" && parts[2]) {
        const session = await loadSession(dataDir, parts[2]);
        if (!session) return send(res, 404, { error: "Review session not found" });

        if (req.method === "GET" && parts.length === 3) {
          return send(res, 200, { session });
        }

        if (req.method === "GET" && parts[3] === "report.md") {
          return send(res, 200, exportReviewMarkdown(session), {
            "content-type": "text/markdown; charset=utf-8"
          });
        }

        if (req.method === "POST" && parts[3] === "feedback") {
          const body = await readBody(req);
          addReviewFeedback(session, body);
          await saveSession(dataDir, session);
          return send(res, 200, { session, markdown: exportReviewMarkdown(session) });
        }

        if (req.method === "PATCH" && parts[3] === "items" && parts[4]) {
          const body = await readBody(req);
          updateReviewItem(session, parts[4], body);
          await saveSession(dataDir, session);
          return send(res, 200, { session });
        }
      }

      return send(res, 404, { error: "Not found" });
    } catch (error) {
      return send(res, 500, { error: error instanceof Error ? error.message : "Internal server error" });
    }
  });
}
