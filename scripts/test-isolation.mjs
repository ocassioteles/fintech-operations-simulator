// Test-only dotenv guard. This is not a replacement for the Codex OS sandbox.
// Prisma 6 embeds repository .env paths in generated code, even with a temp cwd.
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';

export function isEnvironmentFile(path) {
  if (typeof path === 'number') return false;
  const name = basename(
    (path instanceof URL ? fileURLToPath(path) : String(path)).replaceAll('\\', '/')
  ).toLowerCase();
  return (name === '.env' || name.startsWith('.env.')) && name !== '.env.example';
}

function denied(path) {
  return Object.assign(new Error('Environment-file loading disabled in tests'), {
    code: 'ENOENT', syscall: 'open', path: String(path),
  });
}

const existsSync = fs.existsSync.bind(fs);
fs.existsSync = (path) => !isEnvironmentFile(path) && existsSync(path);

for (const name of ['readFileSync', 'openSync']) {
  const original = fs[name].bind(fs);
  fs[name] = (path, ...args) => {
    if (isEnvironmentFile(path)) throw denied(path);
    return original(path, ...args);
  };
}
for (const name of ['readFile', 'open']) {
  const original = fs[name].bind(fs);
  fs[name] = (path, ...args) => {
    if (isEnvironmentFile(path)) {
      const callback = args.at(-1);
      if (typeof callback !== 'function') throw denied(path);
      queueMicrotask(() => callback(denied(path)));
      return;
    }
    return original(path, ...args);
  };
  const promiseOriginal = fs.promises[name].bind(fs.promises);
  fs.promises[name] = async (path, ...args) => {
    if (isEnvironmentFile(path)) throw denied(path);
    return promiseOriginal(path, ...args);
  };
}
syncBuiltinESMExports();
