// Search for gateways in the local network (settings page), with a simulated mDNS: gateways with and without Developer Mode.
// Usage: npm run build && node test/find-gateways.mjs
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';

const { discoverGateways } = await import(new URL('../dist/overkiz/Mdns.js', import.meta.url).href);

const DEV = '_kizboxdev._tcp.local';
const BOX = '_kizbox._tcp.local';

/** Answers like a gateway: PTR → SRV and TXT → A, each only when asked */
class Network extends EventEmitter {
    constructor(boxes) {
        super();
        this.boxes = boxes;
    }

    query(questions, type) {
        const list = Array.isArray(questions) ? questions : [{ name: questions, type }];
        const asked = (askedType, name) => list.some((question) => question.type === askedType && question.name === name);
        const answers = [];
        for (const { pin, ip, services, txt = true } of this.boxes) {
            const host = `gateway-${pin}.local`;
            for (const service of services) {
                const instance = `gateway-${pin}.${service}`;
                if (asked('PTR', service)) {
                    answers.push({ name: service, type: 'PTR', data: instance });
                }
                if (asked('SRV', instance)) {
                    answers.push({ name: instance, type: 'SRV', data: { target: host, port: 8443 } });
                }
                if (asked('TXT', instance) && txt) {
                    answers.push({ name: instance, type: 'TXT', data: [Buffer.from('gateway_pin=' + pin)] });
                }
            }
            if (asked('A', host)) {
                answers.push({ name: host, type: 'A', data: ip });
            }
        }
        // Another device in the network, its name looks like a PIN
        answers.push({ name: 'printer-1111-2222-3333._ipp._tcp.local', type: 'SRV', data: { target: 'printer.local', port: 631 } },
            { name: 'printer.local', type: 'A', data: '192.0.2.99' });
        setTimeout(() => this.emit('response', { answers }), 5);
    }

    destroy() {
        this.destroyed = true;
    }
}

let failed = 0;
async function check(label, boxes, expected) {
    const network = new Network(boxes);
    try {
        const found = await discoverGateways(100, network);
        assert.deepEqual(found.sort((x, y) => x.pin.localeCompare(y.pin)), expected);
        assert.ok(network.destroyed, 'search ended');
        console.log('PASS  ' + label);
    } catch (error) {
        failed++;
        console.log('FAIL  ' + label + '\n      ' + error.message.split('\n').join('\n      '));
    }
}
const a = { pin: '1234-5678-9012', ip: '192.0.2.10' };
const b = { pin: '2222-3333-4444', ip: '192.0.2.11' };

await check('with Developer Mode', [{ ...a, services: [DEV] }], [{ ...a, developerMode: true }]);
await check('both services: once, with Developer Mode', [{ ...a, services: [BOX, DEV] }], [{ ...a, developerMode: true }]);
await check('both services, the other order', [{ ...a, services: [DEV, BOX] }], [{ ...a, developerMode: true }]);
await check('without Developer Mode', [{ ...a, services: [BOX] }], [{ ...a, developerMode: false }]);
await check('PIN only in the name', [{ ...a, services: [BOX], txt: false }], [{ ...a, developerMode: false }]);
await check('two gateways, one without Developer Mode', [{ ...a, services: [BOX, DEV] }, { ...b, services: [BOX] }],
    [{ ...a, developerMode: true }, { ...b, developerMode: false }]);
await check('no gateway', [], []);
console.log(failed ? `Gateway search test FAILED (${failed})` : 'Gateway search test passed');
process.exit(failed ? 1 : 0);
