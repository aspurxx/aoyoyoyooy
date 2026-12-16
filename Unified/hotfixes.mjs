import { createHash } from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import { state } from './config.mjs';
import { signature } from './build.mjs';

// Optional per-season defaults, release overrides, then exact changelist overrides.
export function overrides(build) {
  const files = new Map();
  for (const key of new Set([
    'season-' + build.season,
    build.release,
    ...(build.cl ? [signature(build)] : []),
  ])) {
    const dir = path.join(state, 'hotfixes', key);
    if (!fs.existsSync(dir)) continue;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isFile() || !/^[a-zA-Z0-9_-]+\.ini$/i.test(entry.name)) continue;
      const file = path.join(dir, entry.name);
      const stat = fs.statSync(file);
      if (stat.size > 4194304) throw Error('Oversize hotfix');
      const data = fs.readFileSync(file);
      files.set(entry.name.toLowerCase(), {
        data,
        meta: {
          uniqueFilename: entry.name,
          filename: entry.name,
          length: data.length,
          hash: createHash('sha1').update(data).digest('hex'),
          hash256: createHash('sha256').update(data).digest('hex'),
          uploaded: stat.mtime.toISOString(),
          storageType: 'S3',
          storageIds: {},
          doNotCache: true,
          contentType: 'application/octet-stream',
        },
      });
    }
  }
  return files;
}
