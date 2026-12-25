// Devices without feedback (RTS) with movementDuration: a simulated motor knows its real position and reports nothing.
// Apple Home has to show where the motor really is, also when it gets a new target on the way.
// Usage: npm run build && node test/rts-position.mjs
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
const { default: Device } = await dist('overkiz/models/Device.js');

const storage = fs.mkdtempSync(path.join(os.tmpdir(), 'tahoma-rts-'));
const log = Object.assign(() => {}, { info() {}, debug() {}, success() {}, warn() {}, error() {} });
const C = hap.Characteristic;
const FULL = 4; // seconds from closed to open
const wait = (seconds) => new Promise((r) => setTimeout(r, seconds * 1000));
let n = 0;

/** Motor that starts closed. A movement ends at its limits only, or with "stop" / "my" */
class Motor {
    position = 0;
    direction = 0;
    last = Date.now();
    sent = [];

    update() {
        const now = Date.now();
        this.position = Math.max(0, Math.min(100, this.position + this.direction * (now - this.last) / 10 / FULL));
        this.last = now;
        return Math.round(this.position);
    }

    command(name) {
        this.update();
        this.sent.push(name);
        this.direction = { open: 1, close: -1 }[name] ?? 0;
    }
}

/**
 * Device with a simulated gateway. When a gateway reports an RTS command as completed is not known, so both are tested:
 * "quick" right after sending it, "long" only when the movement has ended.
 */
async function rig(mode, config = {}) {
    const platform = new Platform(log, { platform: 'Tahoma', name: 'T', service: 'local', user: '192.0.2.10', password: 'testtoken' },
        { hap, user: { storagePath: () => storage }, on() {}, platformAccessory: hap.Accessory });
    const motor = new Motor();
    const running = new Map();
    const control = { failNext: false };
    const finish = (id, state, data = {}) => {
        const action = running.get(id);
        if (running.delete(id)) {
            action.emit('update', state, data);
        }
    };
    let executions = 0;
    let current;
    platform.executeAction = async (label, action) => {
        const id = 'exec-' + ++executions;
        const previous = current;
        running.set(id, action);
        if (control.failNext) {
            control.failNext = false;
            setTimeout(() => finish(id, 'FAILED', { failureType: 'TEST' }), 30);
            return id;
        }
        if (mode === 'long' && running.has(previous)) {
            setTimeout(() => finish(previous, 'FAILED', { failureType: 'CMDCANCELLED' }), 20);
        }
        current = id;
        setTimeout(() => {
            action.emit('update', 'IN_PROGRESS', {});
            action.commands.forEach((command) => motor.command(command.name));
            const quick = mode === 'quick' || action.commands[0].name === 'stop';
            setTimeout(() => finish(id, 'COMPLETED'), quick ? 30 : FULL * 1000 + 500);
        }, 20);
        return id;
    };
    platform.clientFor = () => ({
        hasExecution: (id) => running.has(id),
        cancelExecution: async (id) => {
            if (running.has(id)) {
                motor.command('stop');
                setTimeout(() => finish(id, 'FAILED', { failureType: 'CMDCANCELLED' }), 20);
            }
        },
    });
    const device = Object.assign(new Device(), {
        deviceURL: 'rts://0000-0000-0000/' + ++n, label: 'Shutter ' + n, controllableName: 'rts:RollerShutterRTSComponent',
        definition: { type: 'ACTUATOR', uiClass: 'RollerShutter', widgetName: 'UpDownRollerShutter',
            commands: ['open', 'close', 'stop', 'my'].map((commandName) => ({ commandName, nparams: 0 })) },
        states: [],
    });
    platform.devicesConfig[device.label] = { key: device.label, movementDuration: FULL, ...config };
    const MapperClass = await loadMapper('RollerShutter', 'UpDownRollerShutter', device.uniqueName);
    const accessory = new hap.Accessory(device.label, device.uuid);
    new MapperClass(platform, accessory, device).build();
    const service = accessory.getService(hap.Service.WindowCovering);
    const value = (characteristic) => service.getCharacteristic(characteristic).value;
    return {
        motor, control,
        set: (position) => service.getCharacteristic(C.TargetPosition).handleSetRequest(position),
        my: () => service.characteristics.find((characteristic) => characteristic.displayName === 'My').handleSetRequest(true),
        shown: () => value(C.CurrentPosition),
        target: () => value(C.TargetPosition),
        state: () => value(C.PositionState),
    };
}

let failed = 0;
const checks = [];
/** All cases run at the same time, each with its own device */
function check(mode, label, fn, config) {
    checks.push((async () => {
        try {
            await fn(await rig(mode, config));
            console.log(`PASS  ${mode}: ${label}`);
        } catch (error) {
            failed++;
            console.log(`FAIL  ${mode}: ${label}\n      ${error.message.split('\n')[0]}`);
        }
    })());
}
const near = (actual, expected, what, tolerance = 5) =>
    assert.ok(Math.abs(actual - expected) <= tolerance, `${what}: ${actual} instead of ${expected}`);
/** At rest: motor, position and target agree */
function atRest(r, position) {
    near(r.motor.update(), position, 'motor');
    near(r.shown(), r.motor.update(), 'shown');
    assert.equal(r.target(), r.shown(), 'target');
    assert.equal(r.state(), C.PositionState.STOPPED);
}

for (const mode of ['quick', 'long']) {
    check(mode, 'fully open: the position follows on the way, no stop at the end', async (r) => {
        await r.set(100);
        await wait(2.1);
        near(r.shown(), r.motor.update(), 'shown', 30);
        assert.ok(r.shown() > 0 && r.shown() < 100, `shown ${r.shown()} on the way`);
        await wait(3);
        atRest(r, 100);
        assert.deepEqual(r.motor.sent, ['open']);
    });
    check(mode, 'position in between', async (r) => {
        await r.set(60);
        await wait(5);
        atRest(r, 60);
    });
    check(mode, 'new target on the way, same direction', async (r) => {
        await r.set(80);
        await wait(1.7);
        await r.set(50);
        await wait(4);
        atRest(r, 50);
    });
    check(mode, 'new target on the way, other direction', async (r) => {
        await r.set(80);
        await wait(2.6);
        await r.set(20);
        await wait(4);
        atRest(r, 20);
    });
    check(mode, 'fully open, on the way to 20 %', async (r) => {
        await r.set(100);
        await wait(2);
        await r.set(20);
        await wait(4);
        atRest(r, 20);
    });
    check(mode, '"my" on the way stops: position where it stopped', async (r) => {
        await r.set(100);
        await wait(2);
        await r.my();
        await wait(3);
        atRest(r, 50);
    });
    check(mode, 'command fails: position and target as before', async (r) => {
        r.control.failNext = true;
        await r.set(100);
        await wait(1);
        atRest(r, 0);
    });
    if (mode === 'quick') {
        // Not with "long": Mapper keeps only the ID of the latest execution, so the one before cannot be cancelled any more
        check(mode, 'new command on the way fails: the movement before goes on to its target', async (r) => {
            await r.set(80);
            await wait(1.7);
            r.control.failNext = true;
            await r.set(20);
            await wait(5);
            atRest(r, 80);
        });
    }
    check(mode, 'same position again: no command (stop would be "my")', async (r) => {
        await r.set(60);
        await wait(4);
        const { length } = r.motor.sent;
        await r.set(r.shown());
        await wait(1);
        assert.equal(r.motor.sent.length, length);
    });
    check(mode, 'without movementDuration: unchanged', async (r) => {
        await r.set(40);
        await wait(1);
        assert.deepEqual(r.motor.sent, ['my']);
    }, { movementDuration: 0 });
    check(mode, 'defaultPosition: unchanged, shown after a command', async (r) => {
        await r.set(100);
        await wait(FULL + 1);
        assert.equal(r.shown(), 50);
    }, { defaultPosition: 50 });
}
await Promise.all(checks);
fs.rmSync(storage, { recursive: true, force: true });
console.log(failed ? `RTS position test FAILED (${failed})` : 'RTS position test passed');
process.exit(failed ? 1 : 0);
