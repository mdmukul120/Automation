#!/usr/bin/env node
// Health check: verifies the source site is reachable, the store works and the
// API can read what the crawler wrote.

import '../lib/env.mjs';
import { getSource } from '../lib/sources/index.mjs';
import { openStore } from '../lib/storage.mjs';
import { readIndex } from '../lib/api-data.mjs';

async function main() {
  let failures = 0;
  const ok = (m) => console.log(`  ✔ ${m}`);
  const bad = (m) => {
    failures += 1;
    console.log(`  ✘ ${m}`);
  };

  const source = await getSource();
  console.log(`\nsource: ${source.name} (${source.baseUrl})`);
  try {
    const sections = await source.discoverSections();
    if (sections.length) ok(`${sections.length} section(s) discovered: ${sections.map((s) => s.slug).join(', ')}`);
    else bad('no sections discovered — set CRAWLER_SECTIONS manually');
  } catch (err) {
    bad(`source unreachable: ${err.message}`);
  }

  try {
    const store = await openStore();
    ok(`storage driver: ${store.driver}`);
  } catch (err) {
    bad(`storage failed: ${err.message}`);
  }

  try {
    const index = await readIndex();
    ok(`index: ${index.sections?.length || 0} section(s), generated ${index.generated_at || 'never'}`);
  } catch (err) {
    bad(`api read failed: ${err.message}`);
  }

  console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
  process.exitCode = failures ? 1 : 0;
}

main();
