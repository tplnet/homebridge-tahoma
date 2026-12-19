// Rejected session with the local API: the token is rejected (401) while the client polls, also when it tries to
// connect again. The client must keep trying (with back-off) and pick up the events again once the gateway accepts the
// token – without a command or a restart. Uses the simulated gateway (test/mock-gateway.mjs).
// Usage: npm run build && node test/reconnect.mjs
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tahoma-reconnect-test-'));
execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', path.join(tmp, 'key.pem'),
    '-out', path.join(tmp, 'cert.pem'), '-days', '1', '-subj', '/CN=localhost'], { stdio: 'ignore' });
const PORT = '18444';
const gateway = await new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(root, 'test/mock-gateway.mjs'), path.join(tmp, 'key.pem'), path.join(tmp, 'cert.pem'), PORT]);
    child.stdout.on('data', (d) => d.toString().includes('listening') && resolve(child));
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const logs = [];
const log = { debug: (...a) => logs.push('DEBUG ' + a.join(' ')), info: (...a) => logs.push('INFO ' + a.join(' ')),
    warn: (...a) => logs.push('WARN ' + a.join(' ')), error: (...a) => logs.push('ERROR ' + a.join(' ')) };
const { default: Client } = await import(path.join(root, 'dist/overkiz/Client.js'));
const { default: LocalApiClient } = await import(path.join(root, 'dist/overkiz/LocalApiClient.js'));
const { HttpError } = await import(path.join(root, 'dist/overkiz/Http.js'));
// The local API listens on port 8443; point the client to the test port. While `reject` is set, every request
// is answered with 401, as when the gateway no longer accepts the token.
let reject = false;
const fetches = [];
const originalSend = LocalApiClient.prototype.send;
LocalApiClient.prototype.send = function (method, p, body) {
    this.baseUrl = this.baseUrl.replace(':8443/', ':' + PORT + '/');
    if (reject) {
        return Promise.reject(new HttpError(401, { error: 'Not authenticated', errorCode: 'RESOURCE_ACCESS_DENIED' }));
    }
    if (p.endsWith('/fetch')) {
        fetches.push(Date.now());
    }
    return originalSend.call(this, method, p, body);
};

let failed = 0;
const check = (label, ok) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`); failed += ok ? 0 : 1; };

const client = new Client(log, { service: 'local', user: '127.0.0.1', password: 'testtoken', tlsInsecure: true, pollingPeriod: 1,
    refreshPeriod: 0 });
let disconnects = 0;
client.on('disconnect', () => disconnects++);
await client.getDevices();
await sleep(2500);
check('connected and polling', fetches.length > 0);

reject = true;
// longer than the first back-off (10 s): the first new attempt fails as well
await sleep(15000);
check('rejected token: disconnected', disconnects >= 1);
check('rejected token reported', logs.some((l) => l.startsWith('ERROR') && l.includes('Token rejected')));

reject = false;
const resumedAfter = Date.now();
// back-off after the failed attempts: 10 s, 20 s, …
await sleep(30000);
check('events fetched again without a command or restart', fetches.some((t) => t > resumedAfter));

gateway.kill();
client.removeAllListeners();
fs.rmSync(tmp, { recursive: true, force: true });
if (failed) {
    console.log(logs.join('\n'));
}
process.exit(failed ? 1 : 0);
