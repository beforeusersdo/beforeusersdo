#!/usr/bin/env node
import { createBeforeUsersDoServer } from "../index.js";

function readFlag(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  if (index === -1) return fallback;
  return process.argv[index + 1] || fallback;
}

const port = Number(readFlag("port", process.env.PORT || 8788));
const host = readFlag("host", process.env.HOST || "127.0.0.1");
const dataDir = readFlag("data-dir", process.env.BEFOREUSERSDO_DATA_DIR || undefined);
const publicBaseUrl = readFlag("public-base-url", process.env.BEFOREUSERSDO_PUBLIC_BASE_URL || undefined);
const adminToken = readFlag("admin-token", process.env.BEFOREUSERSDO_ADMIN_TOKEN || undefined);
const server = createBeforeUsersDoServer({ port, dataDir, publicBaseUrl, adminToken });

server.listen(port, host, () => {
  const address = server.address();
  const actualPort = typeof address === "object" && address ? address.port : port;
  const displayHost = host === "0.0.0.0" || host === "::" ? "localhost" : host;
  process.stdout.write(`BeforeUsersDo server running at http://${displayHost}:${actualPort}\n`);
  process.stdout.write(`Demo: http://${displayHost}:${actualPort}/example\n`);
  if (!adminToken && (host === "0.0.0.0" || host === "::")) {
    process.stdout.write("Warning: review creation is public because no admin token is configured.\n");
  }
});

function shutdown() {
  server.close(() => process.exit(0));
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
