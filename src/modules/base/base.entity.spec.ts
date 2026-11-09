import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

describe('Entity loading in a fresh Node process', () => {
  // Jest's shared import order can hide cycles that crash Nest at startup.
  it.each([
    './src/modules/base/base.entity',
    './src/modules/users/entities/user.entity',
    './src/modules/notifications/entities/notification.entity',
  ])('loads %s before the complete entity registry', (entry) => {
    const result = spawnSync(
      process.execPath,
      [
        '-r',
        'ts-node/register',
        '-r',
        'tsconfig-paths/register',
        '-e',
        `require(${JSON.stringify(entry)}); require('./src/config/database-entities');`,
      ],
      {
        cwd: resolve(__dirname, '../../..'),
        env: { ...process.env, TS_NODE_TRANSPILE_ONLY: 'true' },
        encoding: 'utf8',
        timeout: 15000,
      },
    );
    expect({
      status: result.status,
      stderr: result.stderr,
      error: result.error?.message,
    }).toEqual({ status: 0, stderr: '', error: undefined });
  });
});
