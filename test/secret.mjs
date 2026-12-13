// Password / token saved obfuscated ("enc:v1:…") with the key of the installation (file in the storage directory):
// readable again, stable, plain values still work, a missing or different key is reported clearly.
// Usage: npm run build && node test/secret.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { conceal, reveal, isConcealed, concealConfig, revealConfig, hasPlainSecret, loadKey, SECRET_PREFIX, KEY_FILE } =
    await import(path.join(root, 'dist/secret.js'));

let failed = 0;
function check(name, fn) {
    try {
        fn();
        console.log('PASS ', name);
    } catch (error) {
        failed++;
        console.log('FAIL ', name, '\n', error.message);
    }
}
const storage = fs.mkdtempSync(path.join(os.tmpdir(), 'tahoma-secret-'));
const other = fs.mkdtempSync(path.join(os.tmpdir(), 'tahoma-secret-other-'));

check('key file: none until created, then random, 32 bytes, only readable by the owner, read again unchanged', () => {
    assert.equal(loadKey(storage), undefined);
    assert.equal(loadKey(undefined, true), undefined, 'no storage directory: no key');
    const key = loadKey(storage, true);
    assert.equal(key.length, 32);
    const file = path.join(storage, KEY_FILE);
    if (process.platform !== 'win32') {
        assert.equal(fs.statSync(file).mode & 0o777, 0o600);
    }
    assert.deepEqual(loadKey(storage), key);
    assert.deepEqual(loadKey(storage, true), key, 'an existing key is kept');
    assert.notDeepEqual(loadKey(other, true), key, 'every installation gets its own key');
});
const key = loadKey(storage);
const otherKey = loadKey(other);

check('a token is saved as "enc:v1:…", not readable, and read back unchanged', () => {
    for (const value of ['testtoken', 'pässwörd mit Leerzeichen & Sonderzeichen €', 'a'.repeat(500)]) {
        const hidden = conceal(value, key);
        assert.ok(hidden.startsWith(SECRET_PREFIX) && isConcealed(hidden));
        assert.ok(!hidden.includes(value.slice(0, 5)), 'the value is not readable in the saved text');
        assert.equal(reveal(hidden, key), value);
    }
});
check('the same value always gives the same text (saving again does not change config.json)', () => {
    assert.equal(conceal('testtoken', key), conceal('testtoken', key));
    assert.notEqual(conceal('testtoken', key), conceal('testtoken2', key));
    assert.notEqual(conceal('testtoken', key), conceal('testtoken', otherKey), 'other installation, other text');
});
check('plain, empty, missing and already obfuscated values pass unchanged', () => {
    assert.equal(reveal('plain', undefined), 'plain');
    assert.equal(conceal('', key), '');
    assert.equal(conceal(undefined, key), undefined);
    assert.equal(reveal(undefined, key), undefined);
    const hidden = conceal('x', key);
    assert.equal(conceal(hidden, key), hidden);
});
check('missing key file, other key and damaged value are reported clearly', () => {
    const hidden = conceal('testtoken', key);
    assert.throws(() => reveal(hidden, undefined), /key file tahoma-secret\.key is missing.*\. Enter it again/);
    assert.throws(() => reveal(hidden, otherKey), /cannot be read with the key file.*\. Enter it again/);
    assert.throws(() => reveal(hidden.slice(0, -4) + 'AAAA', key), /cannot be read/);
});
check('a key file others may read (e.g. restored from a backup) is restricted to the owner again, with a warning', () => {
    if (process.platform === 'win32') {
        return;
    }
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tahoma-secret-mode-'));
    const created = loadKey(dir, true);
    fs.chmodSync(path.join(dir, KEY_FILE), 0o644);
    const warnings = [];
    assert.deepEqual(loadKey(dir, false, (message) => warnings.push(message)), created, 'the key itself is unchanged');
    assert.equal(fs.statSync(path.join(dir, KEY_FILE)).mode & 0o777, 0o600);
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /could be read by other users \(mode 644\) – restricted/);
    loadKey(dir, false, (message) => warnings.push(message));
    assert.equal(warnings.length, 1, 'no warning once restricted');
});
check('damaged key file is reported', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tahoma-secret-bad-'));
    fs.writeFileSync(path.join(dir, KEY_FILE), 'abc\n');
    assert.throws(() => loadKey(dir), /damaged/);
});
check('configurations: password, token alias and tokens of additional gateways, nothing else', () => {
    const config = { platform: 'Tahoma', name: 'TaHoma', user: '192.0.2.10', password: 'p1', token: 't0',
        additionalGateways: [{ gateway: '192.0.2.11', token: 't1' }, { gateway: '192.0.2.12' }] };
    assert.equal(hasPlainSecret(config), true);
    const hidden = concealConfig(config, key);
    assert.equal(hasPlainSecret(hidden), false);
    assert.equal(hasPlainSecret({ name: 'x', password: '' }), false);
    assert.ok(isConcealed(hidden.password) && isConcealed(hidden.token) && isConcealed(hidden.additionalGateways[0].token));
    assert.equal(hidden.user, '192.0.2.10');
    assert.ok(!('token' in hidden.additionalGateways[1]), 'no token added where there was none');
    assert.equal(config.password, 'p1', 'the original configuration is not changed');
    assert.deepEqual(revealConfig(hidden, key), config);
    assert.equal(revealConfig(hidden, otherKey).password, '', 'unreadable: empty in the form, to be entered again');
});

if (failed > 0) {
    console.error(failed + ' secret check(s) failed');
    process.exit(1);
}
console.log('Secret test passed');
