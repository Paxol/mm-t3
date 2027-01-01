import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import EmbeddedPostgres from "embedded-postgres";
import type { GlobalSetupContext } from "vitest/node";

declare module "vitest" {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}

const require = createRequire(import.meta.url);

/**
 * Starts a throwaway Postgres for the test run and hands its URL to the tests.
 * The URL is built here and passed on explicitly, so no `.env` or inherited
 * DATABASE_URL can point the tests at another database.
 */
export default async function setup({ provide }: GlobalSetupContext) {
  const directory = mkdtempSync(path.join(tmpdir(), "paxol-ledger-"));
  // On exit rather than in teardown, which Ctrl-C skips. Embedded-postgres
  // stops the server itself in that case.
  process.once("exit", () =>
    rmSync(directory, { recursive: true, force: true }),
  );

  const password = randomUUID();
  const port = await findFreePort();

  let log = "";
  const postgres = new EmbeddedPostgres({
    databaseDir: path.join(directory, "data"),
    user: "postgres",
    password,
    port,
    persistent: false,
    onLog: (message) => (log += message),
    onError: (error) => (log += String(error)),
  });

  // stop() never resolves when the server didn't start
  let started = false;
  const teardown = async () => {
    if (started) await postgres.stop();
  };

  try {
    await postgres.initialise();
    await postgres.start();
    started = true;

    const databaseUrl = `postgresql://postgres:${password}@127.0.0.1:${port}/postgres`;
    await pushSchema(databaseUrl);

    // Importing @paxol/db also creates the app's own client, which reads this
    process.env.DATABASE_URL = databaseUrl;
    provide("databaseUrl", databaseUrl);
  } catch (cause) {
    await teardown();
    throw new Error(`Could not prepare the test database\n${log}`, { cause });
  }

  return teardown;
}

async function pushSchema(databaseUrl: string) {
  await promisify(execFile)(
    process.execPath,
    [
      require.resolve("prisma/build/index.js"),
      "db",
      "push",
      "--skip-generate",
      "--schema",
      require.resolve("@paxol/db/prisma/schema.prisma"),
    ],
    { env: { ...process.env, DATABASE_URL: databaseUrl }, timeout: 60_000 },
  );
}

function findFreePort() {
  return new Promise<number>((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as AddressInfo;
      server.close(() => resolve(port));
    });
  });
}
