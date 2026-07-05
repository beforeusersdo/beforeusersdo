#!/usr/bin/env node
import { createBeforeUsersDoServer } from "../index.js";

function readFlag(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  if (index === -1) return fallback;
  return process.argv[index + 1] || fallback;
}

const port = Number(readFlag("port", process.env.PORT || 8788));
const dataDir = readFlag("data-dir", process.env.BEFOREUSERSDO_DATA_DIR || undefined);
const server = createBeforeUsersDoServer({ port, dataDir });

server.listen(port, () => {
  process.stdout.write(`BeforeUsersDo server running at http://localhost:${port}\n`);
  process.stdout.write(`Example page: http://localhost:${port}/example\n`);
});

