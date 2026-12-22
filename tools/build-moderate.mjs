// Builds supabase/functions/moderate/index.ts from js/review.js (the review rules) + tools/moderate.handler.js.
// Run:  node tools/build-moderate.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const engine = fs.readFileSync(path.join(root, 'js/review.js'), 'utf8')
  .replace(/^export (async function|function|const)/gm, '$1');
const handler = fs.readFileSync(path.join(root, 'tools/moderate.handler.js'), 'utf8');

const out = `// @ts-nocheck
// GENERATED FILE. Edit js/review.js or tools/moderate.handler.js, then run: node tools/build-moderate.mjs
// Supabase Edge Function "moderate": reviews slides and banners posted by property managers.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

// ===================== review rules (from js/review.js) =====================
${engine}

// ===================== request handler (from tools/moderate.handler.js) =====================
${handler}`;

const dir = path.join(root, 'supabase/functions/moderate');
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, 'index.ts'), out);
console.log('wrote supabase/functions/moderate/index.ts', out.length, 'bytes');
