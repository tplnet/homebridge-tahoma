// Local API: the gateway certificate must come from the Overkiz CA, and with a known PIN (gateway given by its PIN, or
// "gatewayPin" next to an IP address) it must be the certificate of exactly that gateway.
// Uses the simulated gateway (test/mock-gateway.mjs) with a certificate from a test CA instead of the Overkiz CA.
// Usage: npm run build && node test/gateway-pin.mjs
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { default: LocalApiClient } = await import(path.join(root, 'dist/overkiz/LocalApiClient.js'));
const { describeError } = await import(path.join(root, 'dist/overkiz/Http.js'));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tahoma-gateway-pin-'));
const file = (name) => path.join(tmp, name);
const openssl = (...args) => execFileSync('openssl', args, { stdio: 'ignore' });

// test CA and a gateway certificate for gateway-1234-5678-9012.local, like the ones Overkiz issues
openssl('req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=Test Overkiz CA',
    '-keyout', file('ca.key'), '-out', file('ca.pem'));
openssl('req', '-newkey', 'rsa:2048', '-nodes', '-subj', '/CN=gateway-1234-5678-9012.local', '-keyout', file('key.pem'), '-out', file('gw.csr'));
fs.writeFileSync(file('ext.cnf'), 'subjectAltName=DNS:gateway-1234-5678-9012.local\n');
openssl('x509', '-req', '-in', file('gw.csr'), '-CA', file('ca.pem'), '-CAkey', file('ca.key'), '-CAcreateserial', '-days', '1',
    '-extfile', file('ext.cnf'), '-out', file('cert.pem'));
const ca = fs.readFileSync(file('ca.pem'), 'utf8');

const gateway = spawn(process.execPath, [path.join(root, 'test/mock-gateway.mjs'), file('key.pem'), file('cert.pem')]);
await new Promise((resolve) => gateway.stdout.on('data', (d) => String(d).includes('listening') && resolve()));
const log = { debug() {}, info() {}, warn() {}, error() {} };

let failed = 0;
async function check(name, fn) {
    try {
        await fn();
        console.log('PASS ', name);
    } catch (error) {
        failed++;
        console.log('FAIL ', name, '\n', error.message);
    }
}
async function connect(pin, options = { ca }) {
    const api = new LocalApiClient(log, '127.0.0.1', 'testtoken', false, { ...options, pin });
    try {
        await api.connect();
        return { ok: true, pin: api.reportedPin };
    } catch (error) {
        return { ok: false, message: describeError(error) };
    } finally {
        api.close();
    }
}

await check('IP address without gateway PIN: any gateway certificate of the CA is accepted, its PIN is reported', async () => {
    const result = await connect(undefined);
    assert.equal(result.ok, true, result.message);
    assert.equal(result.pin, '1234-5678-9012');
});
await check('IP address with the gateway PIN of this gateway: accepted', async () => {
    const result = await connect('1234-5678-9012');
    assert.equal(result.ok, true, result.message);
});
await check('IP address with the PIN of another gateway: refused with a clear message', async () => {
    const result = await connect('9999-8888-7777');
    assert.equal(result.ok, false);
    assert.match(result.message, /not the configured gateway.*gateway-9999-8888-7777\.local/);
    assert.match(result.message, /search for it again in the plugin settings/);
});
await check('a certificate that does not come from the Overkiz CA is refused', async () => {
    const result = await connect('1234-5678-9012', {});
    assert.equal(result.ok, false);
    assert.match(result.message, /TLS error/);
});
await check('an invalid gateway PIN is reported', async () => {
    assert.throws(() => new LocalApiClient(log, '127.0.0.1', 'testtoken', false, { pin: '1234' }), /Invalid gateway PIN/);
});

gateway.kill('SIGTERM');
if (failed > 0) {
    console.error(failed + ' gateway PIN check(s) failed');
    process.exit(1);
}
console.log('Gateway PIN test passed');
