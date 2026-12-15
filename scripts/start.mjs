import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
if (!existsSync('public/deployment.json')) {
  console.error('Run npm run seed first.');
  process.exit(1);
}
if (!existsSync('dist/index.html')) {
  const built = spawnSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build'], {
    stdio: 'inherit',
  });
  if (built.status !== 0) process.exit(built.status || 1);
}
await import('./server.mjs');
