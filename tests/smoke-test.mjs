import { readFile, access } from 'node:fs/promises';
import { strict as assert } from 'node:assert';

const html = await readFile('index.html', 'utf8');
const mainJs = await readFile('src/main.js', 'utf8');
const rendererJs = await readFile('src/renderer.js', 'utf8');
const enhancerJs = await readFile('src/enhancer.js', 'utf8');
const exportJs = await readFile('src/export.js', 'utf8');
const tauriConf = JSON.parse(await readFile('src-tauri/tauri.conf.json', 'utf8'));

// Single source of truth: no stale public/app.js duplicate
let publicExists = true;
try {
  await access('public/app.js');
} catch {
  publicExists = false;
}
assert.equal(publicExists, false, 'public/app.js duplicate must not exist');

assert.match(html, /Pangea Video Studio/);
assert.match(html, /type="module" src="\/src\/main\.js"/);
assert.match(html, /data-preview="cinema"/);
assert.match(html, /id="downloadLink"/);
assert.match(html, /id="resourcesPanel"/);
assert.match(html, /id="projectsPanel"/);
assert.match(html, /id="helpModal"/);
assert.match(mainJs, /createVideoRenderer/);
assert.match(rendererJs, /#version 300 es/);
assert.match(enhancerJs, /enhanceImageData/);
assert.doesNotMatch(enhancerJs, /% 2 === 0/, 'Enhancer must not skip alternate frames');
assert.match(exportJs, /transcode_export_session/);
assert.equal(tauriConf.productName, 'Pangea Video Studio');
assert.ok(typeof tauriConf.app.security.csp === 'string' && tauriConf.app.security.csp.includes("default-src 'self'"), 'Strict CSP must be enabled');
await access('public/models/realesr-general-x4v3.onnx');
await access('public/ort/ort-wasm-simd-threaded.asyncify.wasm');

console.log('Pangea Video Studio smoke test: OK');
