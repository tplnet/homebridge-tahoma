// A gateway that answers without a single device (e.g. while it is starting): the accessories stay, and with the local
// API the plugin asks again by itself. With the Somfy cloud it does not (the device list may be read once per day).
// Usage: npm run build && node test/empty-device-list.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as hap from '@homebridge/hap-nodejs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = (p) => import(path.join(root, 'dist', p));
const { Platform } = await dist('Platform.js');
const { default: Client } = await dist('overkiz/Client.js');
const { default: Device } = await dist('overkiz/models/Device.js');
const storage = fs.mkdtempSync(path.join(os.tmpdir(), 'tahoma-empty-list-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const light = (id) => Object.assign(new Device(), {
    deviceURL: 'io://0/' + id, label: 'Light ' + id, controllableName: 'io:OnOffIOComponent',
    definition: { type: 'ACTUATOR', uiClass: 'OnOff', widgetName: 'StatefulOnOff', commands: [{ commandName: 'on', nparams: 0 }] },
    states: [{ name: 'core:OnOffState', type: 3, value: 'off' }],
});
const list = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => light(from + i));

/** Starts the platform with cached accessories; `answers`: device lists of each gateway, the last one is repeated */
async function start(config, cached, answers) {
    const result = { created: [], removed: [], warnings: [], asked: answers.map(() => 0) };
    const log = Object.assign(() => {}, { info() {}, debug() {}, success() {}, error() {}, warn: (...a) => result.warnings.push(a.join(' ')) });
    const names = (accessories) => accessories.map((accessory) => accessory.displayName);
    const platform = new Platform(log, { platform: 'Tahoma', name: 'T', password: 'testtoken', refreshPeriod: 0, ...config }, {
        hap, on() {}, user: { storagePath: () => storage }, platformAccessory: hap.Accessory, updatePlatformAccessories() {},
        registerPlatformAccessories: (_plugin, _platform, accessories) => result.created.push(...names(accessories)),
        unregisterPlatformAccessories: (_plugin, _platform, accessories) => result.removed.push(...names(accessories)),
    });
    platform.clients.forEach((client, i) => {
        client.getDevices = async () => answers[i][Math.min(result.asked[i]++, answers[i].length - 1)];
    });
    cached.forEach((device) => platform.configureAccessory(new hap.Accessory(device.label, device.uuid)));
    platform.retryDelay = 0.05;
    await platform.discoverDevices();
    await sleep(500); // tries after 0.05, 0.1 and 0.2 s
    return result;
}
const LOCAL = { service: 'local', user: '192.0.2.10' };

let failed = 0;
async function check(label, fn) {
    try {
        await fn();
        console.log('PASS  ' + label);
    } catch (error) {
        failed++;
        console.log('FAIL  ' + label + '\n      ' + error.message.split('\n').join('\n      '));
    }
}

await check('local: no devices at first, then all: set up without a restart, warned once', async () => {
    const result = await start(LOCAL, list(1, 2), [[[], [], list(1, 3)]]);
    assert.deepEqual(result.removed, []);
    assert.deepEqual(result.created, ['Light 3']);
    assert.equal(result.asked[0], 3, 'no further tries after a complete list');
    assert.equal(result.warnings.length, 1, result.warnings.join('\n'));
});
await check('local, new installation: no devices at first, then all', async () => {
    const result = await start(LOCAL, [], [[[], list(1, 2)]]);
    assert.deepEqual(result.created, ['Light 1', 'Light 2']);
});
await check('two gateways, the second one reports no devices: nothing is removed, asked again', async () => {
    const result = await start({ ...LOCAL, additionalGateways: [{ gateway: '192.0.2.11', token: 'testtoken' }] }, list(1, 12),
        [[list(1, 10)], [[], list(11, 12)]]);
    assert.deepEqual(result.removed, []);
    assert.deepEqual(result.created, []);
    assert.deepEqual(result.asked, [2, 2]);
});
await check('a single device removed in the TaHoma app is still removed', async () => {
    const result = await start(LOCAL, list(1, 5), [[list(1, 4)]]);
    assert.deepEqual(result.removed, ['Light 5']);
    assert.equal(result.asked[0], 1);
});
await check('Somfy cloud: kept, not asked again', async () => {
    const result = await start({ service: 'somfy_europe', user: 'test@example.com' }, list(1, 2), [[[], list(1, 2)]]);
    assert.deepEqual(result.removed, []);
    assert.equal(result.asked[0], 1);
    assert.match(result.warnings.join('\n'), /Safety stop: the gateway reported no devices/);
});
await check('Somfy cloud: scenarios could not be loaded → their switches stay, not asked again', async () => {
    const original = Client.prototype.getActionGroups;
    Client.prototype.getActionGroups = () => Promise.reject('Error 500');
    try {
        // The switches of the scenarios are cached accessories that are not in the device list
        const result = await start({ service: 'somfy_europe', user: 'test@example.com', exposeScenarios: true }, list(1, 14), [[list(1, 10)]]);
        assert.deepEqual(result.removed, []);
        assert.equal(result.asked[0], 1);
        assert.match(result.warnings.join('\n'), /Unable to load scenarios/);
    } finally {
        Client.prototype.getActionGroups = original;
    }
});

fs.rmSync(storage, { recursive: true, force: true });
console.log(failed ? `Empty device list test FAILED (${failed})` : 'Empty device list test passed');
process.exit(failed ? 1 : 0);
