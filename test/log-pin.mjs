// Gateway PINs are shortened in the normal log (logs are often copied into public issues), the debug log keeps them
// Usage: npm run build && node test/log-pin.mjs
import assert from 'node:assert/strict';
import { shortenPins, withShortPins } from '../dist/logPin.js';

assert.equal(shortenPins('Connected to gateway 1234-5678-9012 at 192.0.2.10 (API version 2026.5.3-7)'),
    'Connected to gateway ****-****-9012 at 192.0.2.10 (API version 2026.5.3-7)');
assert.equal(shortenPins('trying gateway-1234-5678-9012.local, 2222-3333-4444'), 'trying gateway-****-****-9012.local, ****-****-4444');
for (const text of ['c4968cc8-5efa-403e-a81e-657f2b34e9ab', '0a1b2c3d-1234-5678-9012-657f2b34e9ab', '12/24/2026', '01234-5678-9012', 'exec-12']) {
    assert.equal(shortenPins(text), text);
}
const lines = [];
const write = (level) => (...args) => lines.push([level, ...args]);
const log = withShortPins({ info: write('info'), warn: write('warn'), error: write('error'), debug: write('debug') });
log.info('Gateway', '1234-5678-9012', 5);
log.warn('1234-5678-9012');
log.error(new Error('gateway 1234-5678-9012 failed'));
const other = new Error('something else');
log.error(other);
log.debug('gateway 1234-5678-9012');
assert.deepEqual(lines[0], ['info', 'Gateway', '****-****-9012', 5]);
assert.deepEqual(lines[1], ['warn', '****-****-9012']);
assert.match(lines[2][1], /^Error: gateway \*{4}-\*{4}-9012 failed\n/);
assert.equal(lines[3][1], other);
assert.deepEqual(lines[4], ['debug', 'gateway 1234-5678-9012']);
console.log('Gateway PINs in the log: test passed');
