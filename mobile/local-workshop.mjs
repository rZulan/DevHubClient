import {randomBytes} from 'node:crypto';
import {readFileSync, watchFile} from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import {isIPv4} from 'node:net';
import {join} from 'node:path';
import {isMobileOAuthProvider, mobileCallbackUri, mobileCertificatePort, mobileLocalPort, mobilePairingPath, mobilePairingPort} from './protocol.ts';

const [lanHost, certificateDirectory] = process.argv.slice(2);
const [first, second] = (lanHost ?? '').split('.').map(Number);
if (!certificateDirectory || !isIPv4(lanHost ?? '') ||
    !(first === 10 || (first === 192 && second === 168) || (first === 172 && second >= 16 && second <= 31))) {
  throw new Error('Use a private IPv4 address and the Workshop certificate directory.');
}

const workshopOrigin = `https://${lanHost}:${mobileLocalPort}`;
const pairingOrigin = `http://127.0.0.1:${mobilePairingPort}`;
const browserOrigin = 'http://localhost:5173';
const upstreamHost = '127.0.0.1:4173';
const apiHost = '127.0.0.1:5288';
const profilePath = '/workshop-local.mobileconfig';
const pfxPath = join(certificateDirectory, 'workshop.pfx');
const readTls = () => ({pfx: readFileSync(pfxPath), passphrase: ''});
const pairs = new Map();
const requestExpiryMs = 10 * 60 * 1000;
const secret = () => randomBytes(32).toString('base64url');
const isSecret = value => typeof value === 'string' && /^[\w-]{43}$/.test(value);

function currentPairs() {
  for (const [token, pair] of pairs) {
    if (pair.expiresAt <= Date.now()) pairs.delete(token);
  }
  return [...pairs.values()];
}

function send(response, status, body) {
  response.writeHead(status, {'Content-Type': 'application/json', 'Cache-Control': 'no-store'});
  response.end(JSON.stringify(body));
}

async function readBody(request, mediaType) {
  if (!request.headers['content-type']?.startsWith(mediaType)) throw new Error('Unexpected content type');
  let size = 0;
  const chunks = [];
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 2048) throw new Error('Request is too large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function phoneRequest(request, response, pathname) {
  if (request.method !== 'POST' || (request.headers.origin && request.headers.origin !== workshopOrigin)) {
    send(response, 403, {error: 'Request is restricted to the local Workshop.'});
    return;
  }

  const active = currentPairs();
  const input = JSON.parse(await readBody(request, 'application/json'));
  if (pathname === `${mobilePairingPath}/start`) {
    const {state, challenge, provider} = input;
    if (!isSecret(state) || !isSecret(challenge) || (provider !== undefined && !isMobileOAuthProvider(provider))) {
      send(response, 400, {error: 'Invalid sign-in request.'});
      return;
    }
    if (active.length >= 16) {
      send(response, 429, {error: 'Too many active sign-in requests.'});
      return;
    }

    let userCode;
    do { userCode = randomBytes(5).toString('hex').toUpperCase(); }
    while (active.some(pair => pair.userCode === userCode));
    const deviceToken = secret();
    const expiresAt = Date.now() + requestExpiryMs;
    pairs.set(deviceToken, {userCode, state, challenge, provider, expiresAt});
    send(response, 201, {userCode: `${userCode.slice(0, 5)}-${userCode.slice(5)}`, deviceToken, expiresAt});
    return;
  }

  if (pathname !== `${mobilePairingPath}/poll`) {
    send(response, 404, {error: 'Unknown local sign-in route.'});
    return;
  }
  const pair = isSecret(input.deviceToken) ? pairs.get(input.deviceToken) : undefined;
  if (!pair) { send(response, 410, {error: 'The request expired.'}); return; }
  if (!pair.authorizationCode) { send(response, 200, {status: 'pending'}); return; }
  const params = new URLSearchParams({code: pair.authorizationCode, state: pair.state});
  send(response, 200, {status: 'approved', url: `${mobileCallbackUri}#${params}`});
}

function pairingForm(response, invalid = false) {
  response.writeHead(invalid ? 404 : 200, {
    'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'same-origin',
    'Content-Security-Policy': "default-src 'none'; form-action 'self' http://localhost:5173; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
  });
  response.end(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Connect your phone to Workshop</title><style>
    :root{color-scheme:light dark;font:16px system-ui}main{max-width:26rem;margin:10vh auto;padding:1.5rem}
    p{line-height:1.6}form{display:grid;gap:.75rem;margin-top:1.5rem}input,button{padding:.9rem;font:inherit;border:1px solid #857a99;border-radius:.75rem}
    button{background:#aa91fa;color:#1b112d;font-weight:650;cursor:pointer}small{color:#a197ae}
  </style><main><h1>Connect your phone</h1><p>Enter the code shown in Workshop on your phone.</p>
  ${invalid ? '<p role="alert">That code is unavailable. Check the code or start again on your phone.</p>' : ''}
  <form method="post" action="/claim"><label for="code">Workshop code</label><input id="code" name="code" minlength="10" maxlength="14" autocomplete="off" autocapitalize="characters" required>
  <button type="submit">Continue to Workshop sign-in</button></form></main></html>`);
}

const desktop = http.createServer(async (request, response) => {
  if (request.headers.host !== `127.0.0.1:${mobilePairingPort}`) { response.writeHead(421).end(); return; }
  if (request.url === '/' && request.method === 'GET') { pairingForm(response); return; }
  try {
    const formOrigin = request.headers.origin;
    const sameOriginForm = formOrigin === pairingOrigin ||
      ((!formOrigin || formOrigin === 'null') && request.headers['sec-fetch-site'] === 'same-origin');
    if (request.url === '/claim' && request.method === 'POST' && sameOriginForm) {
      const fields = new URLSearchParams(await readBody(request, 'application/x-www-form-urlencoded'));
      const code = fields.get('code')?.replace(/[\s-]/g, '').toUpperCase();
      const pair = currentPairs().find(item => item.userCode === code && !item.authorizationCode);
      if (!pair) { pairingForm(response, true); return; }

      pair.ticket ??= secret();
      const params = new URLSearchParams({client: 'mobile-local', state: pair.state, challenge: pair.challenge, ticket: pair.ticket});
      if (pair.provider) params.set('provider', pair.provider);
      response.writeHead(303, {Location: `${browserOrigin}/desktop/authorize?${params}`, 'Cache-Control': 'no-store'}).end();
      return;
    }
    if (request.url === `${mobilePairingPath}/approve` && request.method === 'POST' && request.headers.origin === browserOrigin) {
      const {ticket, code, state} = JSON.parse(await readBody(request, 'application/json'));
      const pair = isSecret(ticket) ? currentPairs().find(item => item.ticket === ticket && item.state === state) : undefined;
      if (!pair || !isSecret(code)) { send(response, 410, {error: 'The phone’s sign-in request expired.'}); return; }
      pair.authorizationCode ??= code;
      send(response, 200, {status: 'approved'});
      return;
    }
    response.writeHead(403).end();
  } catch { if (!response.headersSent) send(response, 400, {error: 'Invalid sign-in request.'}); }
});

function upstreamRequest(request) {
  const target = /^\/(api|hubs)(?:\/|\?|$)/.test(request.url) ? apiHost : upstreamHost;
  const headers = {...request.headers, host: target, 'x-forwarded-proto': 'https'};
  delete headers.forwarded;
  delete headers['x-forwarded-for'];
  delete headers['x-forwarded-host'];
  return http.request(`http://${target}${request.url}`, {method: request.method, headers});
}

const app = https.createServer(readTls(), async (request, response) => {
  if (request.headers.host !== `${lanHost}:${mobileLocalPort}` || !request.url?.startsWith('/') || request.url.startsWith('//')) {
    response.writeHead(421).end();
    return;
  }
  try {
    const url = new URL(request.url, workshopOrigin);
    if (url.pathname.startsWith(`${mobilePairingPath}/`)) {
      await phoneRequest(request, response, url.pathname);
      return;
    }
    const upstream = upstreamRequest(request);
    upstream.on('response', result => {
      response.writeHead(result.statusCode, result.headers);
      result.pipe(response);
    });
    upstream.on('error', () => {
      if (response.headersSent) response.destroy();
      else send(response, 502, {error: 'The local Workshop web client is unavailable.'});
    });
    request.pipe(upstream);
  } catch { if (!response.headersSent) send(response, 400, {error: 'Invalid Workshop request.'}); }
});
watchFile(pfxPath, {interval: 1000, persistent: false}, () => {
  try { app.setSecureContext(readTls()); }
  catch { console.error('Couldn’t reload the local Workshop certificate.'); }
});

app.on('upgrade', (request, socket, head) => {
  if (request.headers.host !== `${lanHost}:${mobileLocalPort}` || request.headers.origin !== workshopOrigin || !request.url?.startsWith('/hubs/')) {
    socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');
    return;
  }
  const upstream = upstreamRequest(request);
  upstream.on('upgrade', (response, next, nextHead) => {
    socket.write(`HTTP/1.1 ${response.statusCode} ${response.statusMessage}\r\n`);
    for (let index = 0; index < response.rawHeaders.length; index += 2) {
      socket.write(`${response.rawHeaders[index]}: ${response.rawHeaders[index + 1]}\r\n`);
    }
    socket.write('\r\n');
    if (nextHead.length) socket.write(nextHead);
    if (head.length) next.write(head);
    next.on('error', () => socket.destroy());
    socket.on('error', () => next.destroy());
    socket.pipe(next).pipe(socket);
  });
  upstream.on('response', response => { response.resume(); socket.end(`HTTP/1.1 ${response.statusCode} Upgrade failed\r\n\r\n`); });
  upstream.on('error', () => socket.destroy());
  upstream.end();
});

const certificates = http.createServer((request, response) => {
  if (request.url !== profilePath || request.method !== 'GET') { response.writeHead(404).end(); return; }
  try {
    const profile = readFileSync(join(certificateDirectory, 'workshop-local.mobileconfig'));
    response.writeHead(200, {'Content-Type': 'application/x-apple-aspen-config', 'Cache-Control': 'no-store',
      'Content-Disposition': 'attachment; filename="workshop-local.mobileconfig"'}).end(profile);
  } catch { response.writeHead(503).end(); }
});

for (const server of [app, desktop, certificates]) {
  server.on('error', error => { console.error(error.message); process.exit(1); });
}
app.listen(mobileLocalPort, lanHost, () => console.log(`Workshop on Wi-Fi: ${workshopOrigin}`));
desktop.listen(mobilePairingPort, '127.0.0.1', () => console.log(`Approve your phone on this PC: ${pairingOrigin}`));
certificates.listen(mobileCertificatePort, lanHost, () => console.log(`iPhone certificate: http://${lanHost}:${mobileCertificatePort}${profilePath}`));
