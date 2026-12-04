import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const MONGOD_PATH =
  process.env.MONGOD_PATH ?? 'C:\\Program Files\\MongoDB\\Server\\8.3\\bin\\mongod.exe';
const MONGOSH_PATH =
  process.env.MONGOSH_PATH ?? 'C:\\Users\\Student\\AppData\\Local\\Programs\\mongosh\\mongosh.exe';
const PORT = 27018;
const DATA_DIR = path.resolve(process.cwd(), '.local-mongo-test');

function runCommand(cmd, args, env = process.env) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: 'inherit', env });
    child.on('error', reject);
    child.on('exit', (code) => resolve(code ?? 1));
  });
}

async function waitForMongoReady() {
  for (let i = 0; i < 30; i++) {
    const code = await new Promise((resolve) => {
      const proc = spawn(
        MONGOSH_PATH,
        [
          `mongodb://127.0.0.1:${PORT}`,
          '--quiet',
          '--eval',
          `try { rs.status(); } catch (e) { rs.initiate({_id:'rs0', members:[{_id:0, host:'127.0.0.1:${PORT}'}]}); } db.adminCommand({ ping: 1 });`,
        ],
        { stdio: 'ignore' }
      );
      proc.on('exit', (c) => resolve(c ?? 1));
      proc.on('error', () => resolve(1));
    });
    if (code === 0) return;
    await delay(500);
  }
  throw new Error('Timed out waiting for local test mongod replica set.');
}

async function main() {
  fs.rmSync(DATA_DIR, { recursive: true, force: true });
  fs.mkdirSync(DATA_DIR, { recursive: true });

  const mongod = spawn(
    MONGOD_PATH,
    ['--dbpath', DATA_DIR, '--port', String(PORT), '--bind_ip', '127.0.0.1', '--replSet', 'rs0'],
    { stdio: 'ignore' }
  );

  let exitCode = 1;
  try {
    await waitForMongoReady();
    // Wait briefly for primary election
    await delay(1200);
    const vitestEntry = path.resolve(process.cwd(), 'node_modules/vitest/vitest.mjs');
    exitCode = await runCommand(process.execPath, [vitestEntry, 'run'], {
      ...process.env,
      MONGODB_URI: `mongodb://127.0.0.1:${PORT}/timebank_test?replicaSet=rs0`,
    });
  } finally {
    mongod.kill('SIGTERM');
    await new Promise((resolve) => {
      mongod.once('exit', resolve);
      setTimeout(() => {
        try {
          mongod.kill('SIGKILL');
        } catch {
          // ignore
        }
        resolve(undefined);
      }, 4000);
    });
    fs.rmSync(DATA_DIR, { recursive: true, force: true });
  }

  process.exit(exitCode);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
