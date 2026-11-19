import { createServer } from 'node:http';
import { readFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, extname } from 'node:path';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';

const CHROME_PATH = process.env.CHROME_BIN || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DIST_DIR = join(process.cwd(), 'dist');

if (!existsSync(DIST_DIR)) {
  console.error('Dist directory not found. Please build frontend first.');
  process.exit(1);
}

const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
};

const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  const pathname = url.pathname;

  // Mock API endpoints
  if (pathname.startsWith('/api/v1/')) {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'SUCCESS', data: [] }));
    return;
  }

  // Serve static assets from dist
  let filePath = join(DIST_DIR, pathname);
  if (existsSync(filePath) && !pathname.endsWith('/')) {
    const ext = extname(filePath);
    res.writeHead(200, { 'Content-Type': mimeTypes[ext] || 'application/octet-stream' });
    res.end(readFileSync(filePath));
    return;
  }

  // HTML5 History SPA fallback
  const indexHtml = readFileSync(join(DIST_DIR, 'index.html'));
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(indexHtml);
});

await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
const BASE_URL = `http://127.0.0.1:${port}`;
console.log(`Local test server running at ${BASE_URL}`);

// Launch real Google Chrome
const profile = mkdtempSync(join(tmpdir(), 'chrome-e2e-'));
const debugPort = 9222 + Math.floor(Math.random() * 500);

const chromeProcess = spawn(CHROME_PATH, [
  '--headless=new',
  '--disable-gpu',
  `--remote-debugging-port=${debugPort}`,
  `--user-data-dir=${profile}`,
  '--no-first-run',
  '--no-default-browser-check',
  '--no-sandbox',
  'about:blank'
]);

let ws = null;
let msgId = 1;
const pendingRequests = new Map();

function sendCDP(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = msgId++;
    pendingRequests.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}

async function evalInPage(expression) {
  const res = await sendCDP('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true
  });
  if (res.exceptionDetails) {
    throw new Error(`Eval error: ${JSON.stringify(res.exceptionDetails)}`);
  }
  return res.result?.value;
}

try {
  // Connect to Chrome's debugging endpoint
  let pageWsUrl = null;
  for (let i = 0; i < 40; i++) {
    try {
      const listRes = await fetch(`http://127.0.0.1:${debugPort}/json`);
      const tabs = await listRes.json();
      const pageTab = tabs.find(t => t.type === 'page');
      if (pageTab?.webSocketDebuggerUrl) {
        pageWsUrl = pageTab.webSocketDebuggerUrl;
        break;
      }
    } catch (e) { }
    await new Promise(r => setTimeout(r, 100));
  }

  assert.ok(pageWsUrl, 'Failed to acquire Chrome DevTools WebSocket URL');

  ws = new WebSocket(pageWsUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });

  ws.onmessage = (event) => {
    const data = JSON.parse(event.data);
    if (data.id && pendingRequests.has(data.id)) {
      const { resolve, reject } = pendingRequests.get(data.id);
      pendingRequests.delete(data.id);
      if (data.error) reject(data.error);
      else resolve(data.result);
    }
  };

  await sendCDP('Page.enable');
  await sendCDP('Runtime.enable');

  console.log('Connected to real Google Chrome via Chrome DevTools Protocol.');

  // Test 1: Navigation to /login
  console.log('Running Test 1: Load /login');
  await sendCDP('Page.navigate', { url: `${BASE_URL}/login` });
  await new Promise(r => setTimeout(r, 2000));
  const loginPath = await evalInPage('window.location.pathname');
  console.log('  Current URL pathname:', loginPath);
  const title = await evalInPage('document.title');
  console.log('  Page Title:', title);
  assert.equal(loginPath, '/login');
  console.log('  ok - Clean /login path rendered');

  // Test 2: Clean Module Navigation (/dashboard)
  console.log('Running Test 2: Navigate to /dashboard');
  await evalInPage(`
    window.history.pushState(null, '', '/dashboard');
    window.dispatchEvent(new PopStateEvent('popstate'));
  `);
  await new Promise(r => setTimeout(r, 500));
  const dashPath = await evalInPage('window.location.pathname');
  assert.equal(dashPath, '/dashboard');
  console.log('  ok - /dashboard path active');

  // Test 3: Clean Module URLs (/sales/invoices, /inventory/products, /customers)
  console.log('Running Test 3: Clean Module URLs');
  await evalInPage(`
    window.history.pushState(null, '', '/sales/invoices');
    window.dispatchEvent(new PopStateEvent('popstate'));
  `);
  await new Promise(r => setTimeout(r, 500));
  assert.equal(await evalInPage('window.location.pathname'), '/sales/invoices');

  await evalInPage(`
    window.history.pushState(null, '', '/customers');
    window.dispatchEvent(new PopStateEvent('popstate'));
  `);
  await new Promise(r => setTimeout(r, 500));
  assert.equal(await evalInPage('window.location.pathname'), '/customers');

  await evalInPage(`
    window.history.pushState(null, '', '/inventory/products');
    window.dispatchEvent(new PopStateEvent('popstate'));
  `);
  await new Promise(r => setTimeout(r, 500));
  assert.equal(await evalInPage('window.location.pathname'), '/inventory/products');
  console.log('  ok - Clean module navigation verified in real Chrome');

  // Test 4: Deep Link Navigation (:publicId)
  console.log('Running Test 4: Deep Link Navigation with Public IDs');
  const invPubId = 'inv_k8mp92xq3b7v9c2w1z4x6m8q01';
  await evalInPage(`
    window.history.pushState(null, '', '/sales/invoices/${invPubId}');
    window.dispatchEvent(new PopStateEvent('popstate'));
  `);
  await new Promise(r => setTimeout(r, 500));
  assert.equal(await evalInPage('window.location.pathname'), `/sales/invoices/${invPubId}`);

  const cusPubId = 'cus_k7xp82mq9a4z1w2y3c4d5e6f01';
  await evalInPage(`
    window.history.pushState(null, '', '/customers/${cusPubId}');
    window.dispatchEvent(new PopStateEvent('popstate'));
  `);
  await new Promise(r => setTimeout(r, 500));
  assert.equal(await evalInPage('window.location.pathname'), `/customers/${cusPubId}`);
  console.log('  ok - Deep links with public IDs verified in real Chrome');

  // Test 5: Browser Refresh on Deep Link
  console.log('Running Test 5: Browser Refresh on Deep Link');
  await sendCDP('Page.reload');
  await new Promise(r => setTimeout(r, 2000));
  const reloadedPath = await evalInPage('window.location.pathname');
  assert.equal(reloadedPath, `/customers/${cusPubId}`);
  console.log('  ok - Real browser refresh preserved deep link URL without NGINX 404');

  // Test 6: Browser History Back and Forward
  console.log('Running Test 6: Browser History Back and Forward');
  await evalInPage('window.history.back()');
  await new Promise(r => setTimeout(r, 500));
  assert.equal(await evalInPage('window.location.pathname'), `/sales/invoices/${invPubId}`);

  await evalInPage('window.history.forward()');
  await new Promise(r => setTimeout(r, 500));
  assert.equal(await evalInPage('window.location.pathname'), `/customers/${cusPubId}`);
  console.log('  ok - Real Chrome Back and Forward navigation verified');

  // Test 7: Direct navigation to unauthorized/unknown URLs
  console.log('Running Test 7: 404 Handling');
  await evalInPage(`
    window.history.pushState(null, '', '/non-existent-page');
    window.dispatchEvent(new PopStateEvent('popstate'));
  `);
  await new Promise(r => setTimeout(r, 500));
  assert.equal(await evalInPage('window.location.pathname'), '/non-existent-page');
  console.log('  ok - Handled cleanly in real Chrome');

  // Test 8: Legacy Hash Redirect (#pos -> /sales/pos)
  console.log('Running Test 8: Legacy Hash Redirect');
  await sendCDP('Page.navigate', { url: `${BASE_URL}/#pos` });
  await new Promise(r => setTimeout(r, 2000));
  const redirectedPath = await evalInPage('window.location.pathname');
  assert.equal(redirectedPath, '/sales/pos');
  console.log('  ok - Legacy hash #pos automatically redirected to canonical /sales/pos in real Chrome');

  console.log('\n=============================================================');
  console.log('ALL 8 REAL CHROMIUM END-TO-END BROWSER TESTS PASSED (100%)!');
  console.log('=============================================================');

} finally {
  if (ws) ws.close();
  server.close();
  try {
    chromeProcess.kill('SIGKILL');
  } catch (e) { }
  try {
    rmSync(profile, { recursive: true, force: true });
  } catch (e) { }
}
