// Somfy cloud: every command goes through INITIALIZED, NOT_TRANSMITTED, TRANSMITTED, IN_PROGRESS, COMPLETED. The local API
// only reports IN_PROGRESS and COMPLETED. Both must look the same in Apple Home.
// Usage: npm run build && node test/cloud-executions.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as hap from '@homebridge/hap-nodejs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = (p) => import(path.join(root, 'dist', p));
const { Platform } = await dist('Platform.js');
const { loadMapper } = await dist('mapperLoader.js');
const { default: SceneMapper } = await dist('SceneMapper.js');
const { default: Device } = await dist('overkiz/models/Device.js');
const { Service: S, Characteristic: C } = hap;
const storage = fs.mkdtempSync(path.join(os.tmpdir(), 'tahoma-cloud-executions-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// State and timeToNextState (-1: nothing follows)
const CLOUD = [['INITIALIZED', 0], ['NOT_TRANSMITTED', 0], ['TRANSMITTED', 0], ['IN_PROGRESS', 0], ['COMPLETED', -1]];
const LOCAL = [['IN_PROGRESS'], ['COMPLETED']];
const FAILED = [['NOT_TRANSMITTED', 0], ['TRANSMITTED', 0], ['IN_PROGRESS', 0], ['FAILED', -1]];
const NOT_SENT = [['NOT_TRANSMITTED', -1]];
const QUEUED = [['NOT_TRANSMITTED', 0], ['TRANSMITTED', 0], ['QUEUED_GATEWAY_SIDE', -1]];

// Class, widget, commands, states, service, characteristic set to a value, characteristics compared
const DEVICES = {
    light: ['Light', 'TimedOnOffLight', ['on', 'off'], [['core:OnOffState', 'off']], S.Switch, C.On, true, [C.On]],
    rtsLight: ['Light', 'OnOffLight', ['on', 'off'], [], S.Switch, C.On, true, [C.On]],
    garage: ['GarageDoor', 'PositionableGarageDoor', ['open', 'close'], [['core:OpenClosedUnknownState', 'closed'], ['core:ClosureState', 100]],
        S.GarageDoorOpener, C.TargetDoorState, C.TargetDoorState.OPEN, [C.CurrentDoorState, C.TargetDoorState]],
    shutter: ['RollerShutter', 'PositionableRollerShutter', ['setClosure'], [['core:ClosureState', 0], ['core:TargetClosureState', 0]],
        S.WindowCovering, C.TargetPosition, 0, [C.CurrentPosition, C.TargetPosition, C.PositionState]],
    rtsShutter: ['RollerShutter', 'UpDownRollerShutter', ['open', 'close', 'stop', 'my'], [],
        S.WindowCovering, C.TargetPosition, 100, [C.CurrentPosition, C.TargetPosition]],
};

/** Platform with the Somfy cloud, but without a connection: events are handed over with `report` */
function cloud() {
    const warnings = [];
    const warn = (...args) => warnings.push(args.join(' '));
    const log = Object.assign(() => {}, { info() {}, debug() {}, success() {}, warn, error: warn });
    const platform = new Platform(log, { platform: 'Tahoma', name: 'T', service: 'somfy_europe', user: 'test@example.com', password: 'test', refreshPeriod: 0 },
        { hap, user: { storagePath: () => storage }, on() {}, platformAccessory: hap.Accessory });
    const client = platform.clients[0];
    const events = [];
    client.api = { unreachable: false, post: async (url) => url.includes('/fetch') ? events.splice(0) : { execId: 'e1' } };
    client.listenerId = 'l1';
    client.setPollingTaskPeriod = () => {};
    const report = async (...states) => {
        events.push(...states.map(([newState, timeToNextState]) => ({ name: 'ExecutionStateChangedEvent', execId: 'e1', newState, timeToNextState })));
        await client.fetchEvents();
    };
    return { platform, client, warnings, report };
}

/** Sends one command and returns what Apple Home shows after each state of the execution */
async function run(name, sequence) {
    const [uiClass, widgetName, commands, states, service, characteristic, value, shown] = DEVICES[name];
    const { platform, client, warnings, report } = cloud();
    platform.clientFor = () => client;
    const device = Object.assign(new Device(), {
        deviceURL: 'io://1/' + name, label: name, controllableName: 'io:Test',
        definition: { type: 'ACTUATOR', uiClass, widgetName, commands: commands.map((commandName) => ({ commandName, nparams: 1 })) },
        states: states.map(([state, v]) => ({ name: state, type: 3, value: v })),
    });
    const accessory = new hap.Accessory(device.label, device.uuid);
    const mapper = new (await loadMapper(uiClass, widgetName, device.uniqueName))(platform, accessory, device);
    mapper.build();
    const now = () => shown.map((c) => Number(accessory.getService(service).getCharacteristic(c).value));
    const result = { before: now(), warnings };
    accessory.getService(service).getCharacteristic(characteristic).handleSetRequest(value).catch(() => {});
    await sleep(750);
    for (const state of sequence) {
        await report(state);
        await sleep(400);
        result[state[0]] = now();
    }
    result.idle = mapper.isIdle && !client.hasExecution();
    return result;
}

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

await Promise.all(Object.keys(DEVICES).flatMap((name) => [
    check(name + ': cloud like local API, no warning', async () => {
        const [viaCloud, viaLocal] = await Promise.all([run(name, CLOUD), run(name, LOCAL)]);
        assert.deepEqual(viaCloud.IN_PROGRESS, viaLocal.IN_PROGRESS);
        assert.deepEqual(viaCloud.COMPLETED, viaLocal.COMPLETED);
        assert.notDeepEqual(viaCloud.NOT_TRANSMITTED, viaCloud.before, 'the requested value stays');
        assert.deepEqual(viaCloud.warnings, []);
        assert.ok(viaCloud.idle);
    }),
    check(name + ': failure after the first steps, and a command that is finally not sent: as before', async () => {
        for (const sequence of [FAILED, NOT_SENT]) {
            const result = await run(name, sequence);
            assert.deepEqual(result[sequence.at(-1)[0]], result.before);
            assert.equal(result.warnings.length, 1);
            assert.ok(result.idle);
        }
    }),
    check(name + ': queued by the gateway: the requested value stays, device idle', async () => {
        const result = await run(name, QUEUED);
        assert.notDeepEqual(result.QUEUED_GATEWAY_SIDE, result.before);
        assert.deepEqual(result.warnings, []);
        assert.ok(result.idle);
    }),
]));
await check('scenario: the switch goes off again when the scenario is completed', async () => {
    const { platform, client, report } = cloud();
    const accessory = new hap.Accessory('Scenario', hap.uuid.generate('scenario'));
    new SceneMapper(platform, accessory, { oid: 'scenario', label: 'Scenario', actions: [] });
    const on = accessory.getService(S.Switch).getCharacteristic(C.On);
    await on.handleSetRequest(true);
    await report(...CLOUD.slice(0, 4));
    assert.equal(Boolean(on.value), true);
    await report(CLOUD.at(-1));
    assert.equal(Boolean(on.value), false);
    assert.ok(!client.hasExecution());
});

fs.rmSync(storage, { recursive: true, force: true });
console.log(failed ? `Cloud executions test FAILED (${failed})` : 'Cloud executions test passed');
process.exit(failed ? 1 : 0);
