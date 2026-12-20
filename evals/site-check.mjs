// The pages must need no key, call no AI and save nothing. Free: node evals/site-check.mjs
import assert from 'node:assert/strict';
import { readFile, readdir, access } from 'node:fs/promises';
import { build } from '../scripts/build-data.mjs';

const site = new URL('../site/', import.meta.url);
const files = (await readdir(site)).filter((f) => /\.(html|css|js)$/.test(f) && f !== 'widget.js'); // the widget is for the store. No page loads it
const pages = files.filter((f) => f.endsWith('.html'));
assert.deepEqual(pages.sort(), ['backend.html', 'conversation.html', 'index.html']);
let links = 0;
for (const f of files) {
  const s = await readFile(new URL(f, site), 'utf8');
  assert.doesNotMatch(s, /widget\.js|\/api\/|XMLHttpRequest|sendBeacon|WebSocket|EventSource|<form|method:|x-advisor-key/i, f);
  for (const [, url] of s.matchAll(/(https?:\/\/[^"'\s)<]+)/g)) assert.match(url, /^https:\/\/(fonts\.googleapis\.com|fonts\.gstatic\.com)/, `${f} points to ${url}`);
  for (const [, call] of s.matchAll(/fetch\(([^)]*)\)/g)) assert.equal(call, "'data/advisor.json'", f);
  for (const [, path] of s.matchAll(/(?:src|href)="([^"$#{][^"#$]*)(?:#[^"]*)?"/g)) if (!/^https?:/.test(path)) { links++; await access(new URL(path, site)); }
}
const saved = JSON.parse(await readFile(new URL('data/advisor.json', site), 'utf8'));
assert.deepEqual(saved, JSON.parse(JSON.stringify(await build())), 'The page data is out of date. Run: npm run build');
for (const i of saved.images) for (const k of ['scene', 'result']) await access(new URL(`checks/${i.id}-${k}.jpg`, site));
console.log(`All page checks passed: ${pages.length} pages, ${links} local links, ${saved.replies.length} saved replies. No keys, AI calls or saved data.`);
