import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BUILD_ID } from './build';

// Tests run from app/web (npm test), so resolve relative to the working directory.
const sw = readFileSync(resolve(process.cwd(), 'public/sw.js'), 'utf8');

describe('build id and service worker', () => {
  it('uses the same build id in the bundle and in public/sw.js (bump both together)', () => {
    const m = /const BUILD_ID = '([^']+)'/.exec(sw);
    expect(m?.[1]).toBe(BUILD_ID);
  });

  it('versions its cache name with the build id', () => {
    expect(sw).toContain('const CACHE = `xi-manager-shell-${BUILD_ID}`');
  });

  it('activates immediately and tells the open pages which build is active', () => {
    expect(sw).toContain('self.skipWaiting()');
    expect(sw).toContain('self.clients.claim()');
    expect(sw).toContain("type: 'xi-manager-sw-activated'");
  });

  it('is network-first for the page, cache-first ONLY for content-hashed /assets/, and never touches /api', () => {
    expect(sw).toContain('networkFirst');
    expect(sw).toContain('immutableFirst');
    expect(sw).toMatch(/startsWith\(BASE \+ 'assets\/'\)[\s\S]{0,80}immutableFirst/); // cache-first is restricted to the hashed files
    expect(sw).not.toMatch(/caches\.match\(req\)\s*\.then/); // old generic cache-first idiom
    expect(sw).not.toMatch(/stale-while-revalidate\s*:\s*true/i);
    expect(sw).toContain("url.pathname.startsWith('/api/')");
  });
});
