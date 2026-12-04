import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';

import { OSSIA_SOURCE } from './download-source.mjs';

/** Check dependency availability; optionally hash every public file. */
export async function verifyDependencies({ entries, baseUrl, full = false } = {}) {
  entries ??= JSON.parse(
    execFileSync(
      'cargo',
      ['run', '--quiet', '-p', 'ossia-backend', '--bin', 'dependency-manifest'],
      {
        encoding: 'utf8',
      },
    ),
  );
  const base = (baseUrl || process.env.OSSIA_RELEASES_URL || OSSIA_SOURCE).replace(/\/$/, '');
  for (const entry of entries) {
    const url = `${base}/dependencies/${entry.path}`;
    if (!full) {
      const response = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(30_000) });
      if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
      if (response.headers.get('content-length') !== String(entry.size))
        throw new Error(`${url}: missing or incorrect Content-Length`);
      console.log(`available ${entry.path}`);
      continue;
    }
    const response = await fetch(url, { signal: AbortSignal.timeout(1_800_000) });
    if (!response.ok || !response.body) throw new Error(`${url}: HTTP ${response.status}`);
    const hash = createHash('sha256');
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > entry.size) throw new Error(`${url}: size exceeds expected`);
      hash.update(chunk);
    }
    if (size !== entry.size || hash.digest('hex') !== entry.sha256)
      throw new Error(`${url}: size or SHA-256 mismatch`);
    console.log(`verified ${entry.path}`);
  }
}
