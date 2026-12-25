// Device mappers: the right mapper is chosen for a device, Apple Home sees the right service, and a change in
// Apple Home sends the right command to the gateway. Runs the mappers with the real HAP library (no Homebridge,
// no gateway: commands are captured instead of sent).
// Usage: npm run build && node test/mappers.mjs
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
const { hasMapper } = await dist('mapperFiles.js');
const { default: Mapper } = await dist('Mapper.js');
const { default: Device } = await dist('overkiz/models/Device.js');

const storage = fs.mkdtempSync(path.join(os.tmpdir(), 'tahoma-mappers-test-'));
const logs = [];
const log = Object.assign((...a) => logs.push(a.join(' ')),
    { info: () => {}, debug: () => {}, success: () => {}, warn: (...a) => logs.push('WARN ' + a.join(' ')),
        error: (...a) => logs.push('ERROR ' + a.join(' ')) });
const api = { hap, user: { storagePath: () => storage }, on: () => {}, platformAccessory: hap.Accessory };
const platform = new Platform(log, { platform: 'Tahoma', name: 'TaHoma', service: 'local', user: '192.0.2.10', password: 'testtoken' }, api);
// Capture the commands instead of sending them to a gateway
let sent = [];
platform.executeAction = (label, action) => {
    sent.push(...action.commands.map((c) => [c.name, ...c.parameters]));
    return Promise.resolve('exec-' + sent.length);
};

let n = 0;
async function setup(uiClass, widgetName, commands, states = [], controllableName = 'io:TestComponent') {
    n++;
    const device = Object.assign(new Device(), {
        deviceURL: `io://0000-0000-0000/${n}`, label: `${uiClass} ${n}`, controllableName,
        definition: { type: 'ACTUATOR', uiClass, widgetName, commands: commands.map((commandName) => ({ commandName, nparams: 1 })) },
        states: states.map(([name, value]) => ({ name, type: typeof value === 'number' ? 1 : 3, value })),
    });
    const MapperClass = await loadMapper(uiClass, widgetName, device.uniqueName);
    const accessory = new hap.Accessory(device.label, device.uuid);
    new MapperClass(platform, accessory, device).build();
    return { MapperClass, accessory, device };
}
/** Waits until the command has been sent (after debounce and batching: 0.8 s at most) */
async function until(condition) {
    for (let waited = 0; waited < 800 && !condition(); waited += 20) {
        await new Promise((r) => setTimeout(r, 20));
    }
    await new Promise((r) => setTimeout(r, 20));
}
/** Set a characteristic as Apple Home does and return the commands sent (after debounce and batching) */
async function set(accessory, service, characteristic, value) {
    sent = [];
    await accessory.getService(service).getCharacteristic(characteristic).handleSetRequest(value).catch(() => {});
    await until(() => sent.length > 0);
    return sent;
}
let failed = 0;
async function check(label, fn) {
    try {
        await fn();
        console.log('PASS  ' + label);
    } catch (error) {
        failed++;
        console.log('FAIL  ' + label + '\n      ' + (error?.message ?? error).split('\n').join('\n      '));
    }
}
const C = hap.Characteristic;
const S = hap.Service;

// Choice of the mapper
await check('mapper: widget without own mapper uses the class mapper', async () => {
    const { default: RollerShutter } = await dist('mappers/RollerShutter.js');
    assert.equal(await loadMapper('RollerShutter', 'PositionableRollerShutter', 'X'), RollerShutter);
});
await check('mapper: widget with own mapper is preferred', async () => {
    const { default: Uno } = await dist('mappers/Awning/PositionableHorizontalAwningUno.js');
    assert.equal(await loadMapper('Awning', 'PositionableHorizontalAwningUno', 'X'), Uno);
});
await check('mapper: unknown class gets the generic mapper', async () => {
    assert.equal(await loadMapper('SomeFutureClass', 'SomeFutureWidget', 'X'), Mapper);
});

await check('mapper: the settings page marks exactly the types without a mapper as not supported', async () => {
    for (const args of [['RollerShutter', 'PositionableRollerShutter', 'X'], ['Awning', 'PositionableHorizontalAwningUno', 'X'],
        ['Generic', 'RTSGeneric', 'X'], ['Generic', 'SomeFutureWidget', 'X'], ['SomeFutureClass', 'SomeFutureWidget', 'X']]) {
        assert.equal(hasMapper(...args), await loadMapper(...args) !== Mapper, args.join(' > '));
    }
    assert.equal(hasMapper('..', 'Mapper', 'X'), false);
});

// Commands per device type
await check('roller shutter: window covering, position 30 % → setClosure 70', async () => {
    const { accessory } = await setup('RollerShutter', 'PositionableRollerShutter', ['setClosure', 'open', 'close', 'stop'],
        [['core:ClosureState', 0], ['core:OpenClosedState', 'open']]);
    assert.deepEqual(await set(accessory, S.WindowCovering, C.TargetPosition, 30), [['setClosure', 70]]);
});
await check('awning (TaHoma: Uno): window covering, position 40 % → setDeployment 40', async () => {
    const { MapperClass, accessory } = await setup('Awning', 'PositionableHorizontalAwningUno',
        ['setDeployment', 'deploy', 'undeploy', 'stop'], [['core:TargetClosureState', 0]]);
    const { default: Uno } = await dist('mappers/Awning/PositionableHorizontalAwningUno.js');
    assert.equal(MapperClass, Uno);
    assert.deepEqual(await set(accessory, S.WindowCovering, C.TargetPosition, 40), [['setDeployment', 40]]);
    assert.deepEqual(await set(accessory, S.WindowCovering, C.TargetPosition, 100), [['setDeployment', 100]]);
});
await check('awning without position feedback (RTS): open / close / my', async () => {
    const { accessory } = await setup('Awning', 'UpDownHorizontalAwning', ['deploy', 'undeploy', 'my', 'stop'], [], 'rts:HorizontalAwningRTSComponent');
    assert.deepEqual(await set(accessory, S.WindowCovering, C.TargetPosition, 100), [['deploy']]);
    assert.deepEqual(await set(accessory, S.WindowCovering, C.TargetPosition, 0), [['undeploy']]);
    assert.deepEqual(await set(accessory, S.WindowCovering, C.TargetPosition, 50), [['my']]);
});
await check('garage door: garage door opener, open / close', async () => {
    const { accessory } = await setup('GarageDoor', 'PositionableGarageDoor', ['open', 'close', 'stop', 'setClosure'],
        [['core:OpenClosedUnknownState', 'closed'], ['core:ClosureState', 100]]);
    assert.deepEqual(await set(accessory, S.GarageDoorOpener, C.TargetDoorState, C.TargetDoorState.OPEN), [['open']]);
    assert.deepEqual(await set(accessory, S.GarageDoorOpener, C.TargetDoorState, C.TargetDoorState.CLOSED), [['close']]);
});
await check('light without dimmer (TaHoma: TimedOnOffLight): switch, on / off', async () => {
    const { accessory } = await setup('Light', 'TimedOnOffLight', ['on', 'off', 'onWithTimer'], [['core:OnOffState', 'off']]);
    assert.deepEqual(await set(accessory, S.Switch, C.On, true), [['on']]);
    assert.deepEqual(await set(accessory, S.Switch, C.On, false), [['off']]);
});
await check('dimmable light: brightness 40 → setIntensity 40', async () => {
    const { accessory } = await setup('Light', 'DimmerLight', ['on', 'off', 'setIntensity'],
        [['core:OnOffState', 'on'], ['core:LightIntensityState', 100]]);
    assert.deepEqual(await set(accessory, S.Lightbulb, C.Brightness, 40), [['setIntensity', 40]]);
});
await check('on/off: switch, on / off', async () => {
    const { accessory } = await setup('OnOff', 'StatefulOnOff', ['on', 'off'], [['core:OnOffState', 'off']]);
    assert.deepEqual(await set(accessory, S.Switch, C.On, true), [['on']]);
    assert.deepEqual(await set(accessory, S.Switch, C.On, false), [['off']]);
});
await check('gate: garage door opener, open / close; pedestrian position as lock', async () => {
    const { accessory } = await setup('Gate', 'OpenCloseSlidingGateWithPedestrianPosition', ['open', 'close', 'stop', 'setPedestrianPosition'],
        [['core:OpenClosedPedestrianState', 'closed']]);
    assert.deepEqual(await set(accessory, S.GarageDoorOpener, C.TargetDoorState, C.TargetDoorState.OPEN), [['open']]);
    assert.deepEqual(await set(accessory, S.GarageDoorOpener, C.TargetDoorState, C.TargetDoorState.CLOSED), [['close']]);
    sent = [];
    await accessory.getServiceById(S.LockMechanism, 'pedestrian').getCharacteristic(C.LockTargetState)
        .handleSetRequest(C.LockTargetState.UNSECURED).catch(() => {});
    await new Promise((r) => setTimeout(r, 800));
    assert.deepEqual(sent, [['setPedestrianPosition']]);
});
await check('venetian blind: closure and slats in one command', async () => {
    const { accessory } = await setup('ExteriorVenetianBlind', 'PositionableExteriorVenetianBlind',
        ['setClosureAndOrientation', 'setClosure', 'setOrientation', 'open', 'close', 'stop'],
        [['core:ClosureState', 0], ['core:SlateOrientationState', 0]]);
    const commands = await set(accessory, S.WindowCovering, C.TargetPosition, 30);
    assert.equal(commands.length, 1);
    assert.equal(commands[0][0], 'setClosureAndOrientation');
    assert.equal(commands[0][1], 70);
});
/** Set position and slat angle as a scene does; returns the actions sent, each with its commands */
async function scene(accessory, position, angle, angleFirst = false) {
    const service = accessory.getService(S.WindowCovering);
    const requests = [[C.TargetPosition, position], [C.TargetHorizontalTiltAngle, angle]];
    const actions = [];
    const execute = platform.executeAction;
    platform.executeAction = (label, action) => {
        actions.push(action);
        return Promise.resolve('exec-scene');
    };
    try {
        await Promise.all((angleFirst ? requests.reverse() : requests)
            .map(([characteristic, value]) => service.getCharacteristic(characteristic).handleSetRequest(value)));
        await new Promise((r) => setTimeout(r, 1200));
    } finally {
        platform.executeAction = execute;
    }
    return actions;
}
const commandsOf = (actions) => actions.map((action) => action.commands.map((c) => [c.name, ...c.parameters]));
const blind = (...commands) => setup('VenetianBlind', 'DynamicVenetianBlind', [...commands, 'open', 'close', 'stop'],
    [['core:ClosureState', 40], ['core:SlateOrientationState', 0]]);
for (const angleFirst of [false, true]) {
    const order = angleFirst ? 'angle first' : 'position first';
    await check(`venetian blind: scene with position and slat angle (${order}) → one action with both new values`, async () => {
        for (const [position, closure] of [[0, 100], [100, 0], [40, 60]]) {
            const { accessory } = await blind('setClosure', 'setOrientation');
            assert.deepEqual(commandsOf(await scene(accessory, position, 0, angleFirst)), [[['setClosure', closure], ['setOrientation', 50]]]);
            const { accessory: combined } = await blind('setClosureAndOrientation');
            assert.deepEqual(commandsOf(await scene(combined, position, 0, angleFirst)), [[['setClosureAndOrientation', closure, 50]]]);
        }
    });
}
await check('venetian blind: only the position or only the slat angle → one action, the other value is kept', async () => {
    const { accessory } = await blind('setClosure', 'setOrientation');
    assert.deepEqual(await set(accessory, S.WindowCovering, C.TargetPosition, 0), [['setClosure', 100], ['setOrientation', 0]]);
    assert.deepEqual(await set(accessory, S.WindowCovering, C.TargetHorizontalTiltAngle, 0), [['setClosure', 100], ['setOrientation', 50]]);
});
await check('venetian blind: failed scene → slat angle shown as before', async () => {
    const { accessory } = await blind('setClosure', 'setOrientation');
    const [action] = await scene(accessory, 0, 0);
    action.emit('update', 'FAILED', { failureType: 'TEST' });
    assert.equal(accessory.getService(S.WindowCovering).getCharacteristic(C.TargetHorizontalTiltAngle).value, -90);
});
await check('venetian blind: closing that cannot be sent → error in Apple Home', async () => {
    const { accessory } = await blind('setClosure', 'setOrientation');
    const execute = platform.executeAction;
    platform.executeAction = () => Promise.reject(new Error('TEST not sent'));
    try {
        await assert.rejects(accessory.getService(S.WindowCovering).getCharacteristic(C.TargetPosition).handleSetRequest(0));
    } finally {
        platform.executeAction = execute;
    }
});
await check('venetian blind without feedback (RTS): open / close / my, "reverse" swaps open and close', async () => {
    for (const reverse of [false, true]) {
        platform.devicesConfig.VenetianBlind = { key: 'VenetianBlind', reverse };
        try {
            const { accessory } = await setup('VenetianBlind', 'UpDownVenetianBlind', ['open', 'close', 'my', 'stop'], [], 'rts:VenetianBlindRTSComponent');
            assert.deepEqual(await set(accessory, S.WindowCovering, C.TargetPosition, 100), [[reverse ? 'close' : 'open']]);
            assert.deepEqual(await set(accessory, S.WindowCovering, C.TargetPosition, 0), [[reverse ? 'open' : 'close']]);
            assert.deepEqual(await set(accessory, S.WindowCovering, C.TargetPosition, 50), [['my']]);
        } finally {
            delete platform.devicesConfig.VenetianBlind;
        }
    }
});
// Motors without core:TargetClosureState that report an end position slightly off (e.g. 99 % closed)
{
    const setupShutter = (uiClass = 'RollerShutter', widget = 'PositionableRollerShutter', start = 0, extra = []) =>
        setup(uiClass, widget, ['setClosure', 'open', 'close', 'stop'], [['core:ClosureState', start], ...extra], 'zigbee:TestComponent');
    const report = async (device, value, name = 'core:ClosureState') => {
        device.updateStates([{ name, type: 1, value }]);
        await new Promise((r) => setTimeout(r, 150));
    };
    /** Command from Apple Home that the gateway reports as completed before the position arrives */
    const request = async (accessory, target) => {
        const execute = platform.executeAction;
        let action;
        platform.executeAction = (label, newAction) => {
            action = newAction;
            return execute(label, newAction);
        };
        try {
            await set(accessory, S.WindowCovering, C.TargetPosition, target);
        } finally {
            platform.executeAction = execute;
        }
        action.emit('update', 'IN_PROGRESS');
        action.emit('update', 'COMPLETED');
    };
    const shown = (accessory) => [C.CurrentPosition, C.TargetPosition].map((c) => accessory.getService(S.WindowCovering).getCharacteristic(c).value);
    for (const [label, target, reported] of [['closed', 0, 99], ['open', 100, 2], ['40 %', 40, 61]]) {
        await check(`roller shutter without target state: ${label} requested, ${reported} reported after the end → shown as requested`, async () => {
            const { accessory, device } = await setupShutter('RollerShutter', 'PositionableRollerShutter', target === 100 ? 100 : 0);
            await request(accessory, target);
            await report(device, reported);
            assert.deepEqual(shown(accessory), [target, target]);
        });
    }
    await check('roller shutter without target state: moved with the remote control → end positions as open / closed, others as reported', async () => {
        const { accessory, device } = await setupShutter();
        for (const [reported, position] of [[99, 0], [50, 50], [4, 96], [3, 100], [90, 10], [96, 4], [98, 0], [95, 5], [93, 7]]) {
            await report(device, reported);
            assert.deepEqual(shown(accessory), [position, position], `reported ${reported}`);
        }
    });
    await check('roller shutter without target state: 2 % requested → stays 2 %', async () => {
        const { accessory, device } = await setupShutter();
        await request(accessory, 2);
        await report(device, 98);
        assert.deepEqual(shown(accessory), [2, 2]);
    });
    await check('roller shutter without target state: 99 reported at the start → closed', async () => {
        const { accessory } = await setupShutter('RollerShutter', 'PositionableRollerShutter', 99);
        assert.deepEqual(shown(accessory), [0, 0]);
    });
    await check('roller shutter with target state: position as before', async () => {
        const { accessory, device } = await setupShutter('RollerShutter', 'PositionableRollerShutter', 0, [['core:TargetClosureState', 0]]);
        await report(device, 100, 'core:TargetClosureState');
        await report(device, 98);
        assert.deepEqual(shown(accessory), [0, 0]);
        await report(device, 95, 'core:TargetClosureState');
        await report(device, 90);
        assert.deepEqual(shown(accessory), [10, 5]);
    });
    await check('awning without target state: 99 reported for 100 → shown as requested', async () => {
        const { accessory, device } = await setup('Awning', 'PositionableHorizontalAwning', ['setDeployment', 'stop'], [['core:ClosureState', 0]]);
        await request(accessory, 100);
        await report(device, 99);
        assert.deepEqual(shown(accessory), [100, 100]);
    });
}
await check('a device without a command of its own stays idle while another device moves', async () => {
    const { accessory, device } = await setup('RollerShutter', 'PositionableRollerShutter', ['setClosure'], [['core:ClosureState', 0]]);
    platform.client.executionPool['exec-of-another-device'] = {};
    try {
        // idle: the position reported by the gateway is shown as the target in Apple Home
        device.updateStates([{ name: 'core:ClosureState', type: 1, value: 60 }]);
        await new Promise((r) => setTimeout(r, 300));
        assert.equal(accessory.getService(S.WindowCovering).getCharacteristic(C.TargetPosition).value, 40);
    } finally {
        delete platform.client.executionPool['exec-of-another-device'];
    }
});
// A command that does not finish: the gateway sends no state (nothing changed), Apple Home must show the real state again
const { OPEN, CLOSED, OPENING, STOPPED } = C.CurrentDoorState;
async function door(uiClass, widgetName, states, controllableName) {
    const { accessory, device } = await setup(uiClass, widgetName, ['open', 'close', 'stop', 'setPedestrianPosition'], states, controllableName);
    const service = accessory.getService(S.GarageDoorOpener);
    const actions = [];
    return {
        accessory, actions,
        report: async (name, value) => {
            device.updateStates([{ name, type: 1, value }]);
            await new Promise((r) => setTimeout(r, 150)); // states are handed on together after 100 ms
        },
        shown: () => [service.getCharacteristic(C.CurrentDoorState).value, service.getCharacteristic(C.TargetDoorState).value],
        send: async (target, characteristic = service.getCharacteristic(C.TargetDoorState)) => {
            const execute = platform.executeAction;
            platform.executeAction = (label, action) => {
                actions.push(action);
                return Promise.resolve('exec-door');
            };
            await characteristic.handleSetRequest(target);
            platform.executeAction = execute;
            return actions.at(-1);
        },
    };
}
for (const end of ['FAILED', 'TIMED_OUT', 'NOT_TRANSMITTED']) {
    for (const [reported, state, target] of [['open', OPEN, C.TargetDoorState.CLOSED], ['closed', CLOSED, C.TargetDoorState.OPEN]]) {
        for (const [uiClass, widget, stateName] of [['GarageDoor', 'PositionableGarageDoor', 'core:OpenClosedUnknownState'],
            ['Gate', 'OpenCloseSlidingGateWithPedestrianPosition', 'core:OpenClosedPedestrianState']]) {
            await check(`${uiClass}: ${reported}, command ends with ${end} → ${reported} again`, async () => {
                const { send, shown } = await door(uiClass, widget, [[stateName, reported]]);
                const action = await send(target);
                action.emit('update', 'IN_PROGRESS');
                assert.notEqual(shown()[0], state);
                action.emit('update', end, { failureType: 'TEST' });
                assert.deepEqual(shown(), [state, state]);
            });
        }
    }
}
await check('garage door: stopped on the way (state unknown) → stopped, never closed', async () => {
    const { send, shown } = await door('GarageDoor', 'PositionableGarageDoor', [['core:OpenClosedUnknownState', 'unknown'], ['core:OpenClosedState', 'closed']]);
    const action = await send(C.TargetDoorState.CLOSED);
    action.emit('update', 'IN_PROGRESS');
    action.emit('update', 'FAILED', { failureType: 'TEST' });
    assert.deepEqual(shown(), [STOPPED, C.TargetDoorState.OPEN]);
});
await check('garage door: a replaced command that fails does not change what the new one shows', async () => {
    const { send, shown, actions } = await door('GarageDoor', 'PositionableGarageDoor', [['core:OpenClosedUnknownState', 'open']]);
    (await send(C.TargetDoorState.CLOSED)).emit('update', 'IN_PROGRESS');
    (await send(C.TargetDoorState.OPEN)).emit('update', 'IN_PROGRESS');
    actions[0].emit('update', 'FAILED', { failureType: 'CMDCANCELLED' });
    assert.deepEqual(shown(), [OPENING, C.TargetDoorState.OPEN]);
    // the gateway reported "open" all the time, so no state follows
    actions[1].emit('update', 'COMPLETED');
    assert.deepEqual(shown(), [OPEN, C.TargetDoorState.OPEN]);
});
await check('garage door: completed before the new state arrives → still closing, no jump back to open', async () => {
    const { send, shown } = await door('GarageDoor', 'PositionableGarageDoor', [['core:OpenClosedUnknownState', 'open']]);
    const action = await send(C.TargetDoorState.CLOSED);
    action.emit('update', 'IN_PROGRESS');
    action.emit('update', 'COMPLETED');
    assert.deepEqual(shown(), [C.CurrentDoorState.CLOSING, C.TargetDoorState.CLOSED]);
});
// Stopped with the remote control: the gateway reports COMPLETED and only a new position (log of a real door)
const GarageDoor = (await dist('mappers/GarageDoor.js')).default;
const settled = () => new Promise((r) => setTimeout(r, 450));
GarageDoor.settleDelay = 300;
GarageDoor.settleDelayWithoutPosition = 300;
const openDoor = [['core:OpenClosedUnknownState', 'open'], ['core:ClosureState', 0]];
await check('garage door: stopped with the remote control while closing → stopped, then closed or open by remote control', async () => {
    for (const [name, value, state] of [['core:OpenClosedUnknownState', 'closed', CLOSED], ['core:ClosureState', 2, OPEN]]) {
        const { send, shown, report } = await door('GarageDoor', 'PositionableGarageDoor', openDoor);
        const action = await send(C.TargetDoorState.CLOSED);
        action.emit('update', 'IN_PROGRESS');
        action.emit('update', 'COMPLETED');
        await report('core:ClosureState', 29);
        assert.deepEqual(shown(), [C.CurrentDoorState.CLOSING, C.TargetDoorState.CLOSED], 'not right away');
        await settled();
        assert.deepEqual(shown(), [STOPPED, C.TargetDoorState.OPEN]);
        await report('core:ClosureState', 15);
        assert.deepEqual(shown(), [STOPPED, C.TargetDoorState.OPEN]);
        await report(name, value);
        assert.deepEqual(shown(), [state, state]);
    }
});
await check('garage door: position still changes after COMPLETED → not shown as stopped, closed at the end', async () => {
    const { send, shown, report } = await door('GarageDoor', 'PositionableGarageDoor', openDoor);
    const action = await send(C.TargetDoorState.CLOSED);
    action.emit('update', 'IN_PROGRESS');
    action.emit('update', 'COMPLETED');
    for (const closure of [30, 60, 90]) {
        await report('core:ClosureState', closure);
        assert.equal(shown()[0], C.CurrentDoorState.CLOSING);
    }
    await report('core:OpenClosedUnknownState', 'closed');
    await settled();
    assert.deepEqual(shown(), [CLOSED, C.TargetDoorState.CLOSED]);
});
await check('garage door: "open" reported late while it is closing → still closing, open again if the command fails', async () => {
    for (const end of ['closed', 'FAILED']) {
        const { send, shown, report } = await door('GarageDoor', 'PositionableGarageDoor', [['core:OpenClosedUnknownState', 'closed'], ['core:ClosureState', 100]]);
        const open = await send(C.TargetDoorState.OPEN);
        open.emit('update', 'IN_PROGRESS');
        const close = await send(C.TargetDoorState.CLOSED);
        close.emit('update', 'IN_PROGRESS');
        open.emit('update', 'FAILED', { failureType: 'CMDCANCELLED' });
        await report('core:OpenClosedUnknownState', 'open');
        assert.deepEqual(shown(), [C.CurrentDoorState.CLOSING, C.TargetDoorState.CLOSED]);
        if (end === 'closed') {
            await report('core:OpenClosedUnknownState', 'closed');
            close.emit('update', 'COMPLETED');
            assert.deepEqual(shown(), [CLOSED, C.TargetDoorState.CLOSED]);
        } else {
            close.emit('update', 'FAILED', { failureType: 'TEST' });
            assert.deepEqual(shown(), [OPEN, C.TargetDoorState.OPEN]);
        }
    }
});
await check('garage door: a new command after stopping is not disturbed', async () => {
    const { send, shown, report } = await door('GarageDoor', 'PositionableGarageDoor', openDoor);
    const action = await send(C.TargetDoorState.CLOSED);
    action.emit('update', 'IN_PROGRESS');
    action.emit('update', 'COMPLETED');
    await report('core:ClosureState', 29);
    (await send(C.TargetDoorState.OPEN)).emit('update', 'IN_PROGRESS');
    await settled();
    assert.deepEqual(shown(), [OPENING, C.TargetDoorState.OPEN]);
});
await check('garage door without position: completed, but still reported as open → open again after a while', async () => {
    const { send, shown } = await door('GarageDoor', 'PositionableGarageDoor', openDoor.slice(0, 1));
    const action = await send(C.TargetDoorState.CLOSED);
    action.emit('update', 'IN_PROGRESS');
    action.emit('update', 'COMPLETED');
    await settled();
    assert.deepEqual(shown(), [OPEN, C.TargetDoorState.OPEN]);
});
await check('garage door without feedback (RTS): failed command → back to the state before', async () => {
    const { send, shown } = await door('GarageDoor', 'UpDownGarageDoor', [], 'rts:GarageDoorRTSComponent');
    assert.deepEqual(shown(), [CLOSED, C.TargetDoorState.CLOSED]);
    const action = await send(C.TargetDoorState.OPEN);
    action.emit('update', 'IN_PROGRESS');
    action.emit('update', 'FAILED', { failureType: 'TEST' });
    assert.deepEqual(shown(), [CLOSED, C.TargetDoorState.CLOSED]);
});
await check('gate: failed pedestrian command → locked again', async () => {
    const { accessory, send } = await door('Gate', 'OpenCloseSlidingGateWithPedestrianPosition', [['core:OpenClosedPedestrianState', 'closed']]);
    const lock = accessory.getServiceById(S.LockMechanism, 'pedestrian');
    const action = await send(C.LockTargetState.UNSECURED, lock.getCharacteristic(C.LockTargetState));
    action.emit('update', 'IN_PROGRESS');
    action.emit('update', 'FAILED', { failureType: 'TEST' });
    assert.equal(lock.getCharacteristic(C.LockTargetState).value, C.LockTargetState.SECURED);
    assert.equal(lock.getCharacteristic(C.LockCurrentState).value, C.LockCurrentState.SECURED);
});
// Sensors, heating, water heating and alarm systems: what Apple Home shows for the states of the gateway. The states and
// commands are the ones the mappers know, not recorded from real devices.
const report = async (device, states, wait = 150) => {
    device.updateStates(Object.entries(states).map(([name, value]) => ({ name, type: typeof value === 'number' ? 1 : 3, value })));
    await new Promise((r) => setTimeout(r, wait));
};
const COMPUTED = 700; // states computed from several ones are shown 0.5 s after the last one
const value = (accessory, service, characteristic) => accessory.getService(service).getCharacteristic(characteristic).value;
const DEFECT = [['lowBattery', C.StatusLowBattery, 1], ['dead', C.StatusFault, 1], ['noDefect', C.StatusFault, 0], ['noDefect', C.StatusLowBattery, 0]];
for (const [uiClass, widget, state, service, characteristic, cases, withDefect] of [
    ['TemperatureSensor', 'TemperatureSensor', 'core:TemperatureState', S.TemperatureSensor, C.CurrentTemperature, [[21.5, 21.5], [294.65, 21.5]]],
    ['HumiditySensor', 'RelativeHumiditySensor', 'core:RelativeHumidityState', S.HumiditySensor, C.CurrentRelativeHumidity, [[45, 45]]],
    ['LightSensor', 'LuminanceSensor', 'core:LuminanceState', S.LightSensor, C.CurrentAmbientLightLevel, [[1200, 1200]]],
    ['ContactSensor', 'ContactSensor', 'core:ContactState', S.ContactSensor, C.ContactSensorState, [['open', 1], ['closed', 0], ['tilt', 1]], true],
    ['WindowHandle', 'ThreeWayWindowHandle', 'core:ThreeWayHandleDirectionState', S.ContactSensor, C.ContactSensorState, [['open', 1], ['closed', 0], ['tilt', 1]]],
    ['OccupancySensor', 'OccupancySensor', 'core:OccupancyState', S.OccupancySensor, C.OccupancyDetected, [['personInside', 1], ['noPersonInside', 0]], true],
    ['OccupancySensor', 'MotionSensor', 'core:OccupancyState', S.MotionSensor, C.MotionDetected, [['personInside', true], ['noPersonInside', false]], true],
    ['RainSensor', 'RainSensor', 'core:RainState', S.ContactSensor, C.ContactSensorState, [['detected', 1], ['notDetected', 0]], true],
    ['WaterSensor', 'WaterDetectionSensor', 'core:WaterDetectionState', S.LeakSensor, C.LeakDetected, [['detected', 1], ['notDetected', 0]]],
    ['HumiditySensor', 'WaterDetectionSensor', 'core:WaterDetectionState', S.LeakSensor, C.LeakDetected, [['detected', 1], ['notDetected', 0]]],
    ['SmokeSensor', 'SmokeSensor', 'core:SmokeState', S.SmokeSensor, C.SmokeDetected, [['detected', 1], ['notDetected', 0]], true],
    ['AirSensor', 'CO2Sensor', 'core:CO2ConcentrationState', S.AirQualitySensor, C.CarbonDioxideLevel, [[800, 800], [2500, 2500]], true],
]) {
    await check(`sensor ${uiClass} > ${widget}: value${withDefect ? ', battery and fault' : ''}`, async () => {
        const { accessory, device } = await setup(uiClass, widget, [], [[state, typeof cases[0][0] === 'number' ? 0 : ''], ...(withDefect ? [['core:SensorDefectState', '']] : [])]);
        for (const [reported, shown] of cases) {
            await report(device, { [state]: reported });
            assert.equal(value(accessory, service, characteristic), shown, `${state} ${reported}`);
        }
        for (const [reported, shownIn, shown] of withDefect ? DEFECT : []) {
            await report(device, { 'core:SensorDefectState': reported });
            assert.equal(value(accessory, service, shownIn), shown, `defect ${reported}`);
        }
    });
}
await check('smoke sensor (io): low battery of the sensor part', async () => {
    const { accessory, device } = await setup('SmokeSensor', 'SmokeSensor', [], [['core:SmokeState', 'notDetected'], ['io:MaintenanceSensorPartBatteryState', 'normal']]);
    await report(device, { 'io:MaintenanceSensorPartBatteryState': 'low' });
    assert.equal(value(accessory, S.SmokeSensor, C.StatusLowBattery), 1);
});

const HEATING = C.TargetHeatingCoolingState;
const thermostat = (accessory) => [C.TargetHeatingCoolingState, C.CurrentHeatingCoolingState, C.TargetTemperature]
    .map((characteristic) => value(accessory, S.Thermostat, characteristic));
await check('Somfy thermostat: modes, temperature and derogation', async () => {
    const { accessory, device } = await setup('HeatingSystem', 'SomfyThermostat', ['setDerogation', 'exitDerogation', 'refreshState'], [
        ['core:TemperatureState', 20.4], ['core:TargetTemperatureState', 19], ['core:DerogatedTargetTemperatureState', 21], ['core:DerogationActivationState', 'inactive'],
        ['somfythermostat:HeatingModeState', 'atHomeMode'], ['somfythermostat:DerogationHeatingModeState', 'manualMode'],
        ['somfythermostat:AtHomeTargetTemperatureState', 19], ['somfythermostat:SleepingModeTargetTemperatureState', 16], ['somfythermostat:AwayModeTargetTemperatureState', 15]]);
    await new Promise((r) => setTimeout(r, COMPUTED));
    assert.equal(value(accessory, S.Thermostat, C.CurrentTemperature).toFixed(1), '20.4');
    assert.deepEqual(thermostat(accessory), [HEATING.AUTO, HEATING.HEAT, 19]);
    await report(device, { 'core:DerogationActivationState': 'active', 'somfythermostat:DerogationHeatingModeState': 'sleepingMode' }, COMPUTED);
    assert.deepEqual(thermostat(accessory), [HEATING.COOL, HEATING.COOL, 16]);
    await report(device, { 'somfythermostat:DerogationHeatingModeState': 'awayMode' }, COMPUTED);
    assert.deepEqual(thermostat(accessory), [HEATING.OFF, HEATING.OFF, 15]);
    assert.deepEqual(await set(accessory, S.Thermostat, C.TargetHeatingCoolingState, HEATING.HEAT), [['setDerogation', 'atHomeMode', 'further_notice']]);
    assert.deepEqual(await set(accessory, S.Thermostat, C.TargetHeatingCoolingState, HEATING.AUTO), [['exitDerogation']]);
    assert.deepEqual(await set(accessory, S.Thermostat, C.TargetTemperature, 20.5), [['setDerogation', 20.5, 'further_notice']]);
});
await check('io heating valve: modes and temperature', async () => {
    const { accessory, device } = await setup('HeatingSystem', 'ValveHeatingTemperatureInterface', ['setDerogation', 'exitDerogation'],
        [['core:OperatingModeState', 'auto'], ['io:CurrentHeatingModeState', 'comfort'], ['core:TargetRoomTemperatureState', 21]]);
    await new Promise((r) => setTimeout(r, COMPUTED));
    assert.deepEqual(thermostat(accessory), [HEATING.AUTO, HEATING.HEAT, 21]);
    await report(device, { 'core:OperatingModeState': 'manual', 'io:CurrentHeatingModeState': 'eco', 'core:TargetRoomTemperatureState': 17 }, COMPUTED);
    assert.deepEqual(thermostat(accessory), [HEATING.COOL, HEATING.COOL, 17]);
    assert.deepEqual(await set(accessory, S.Thermostat, C.TargetHeatingCoolingState, HEATING.OFF), [['setDerogation', 'away', 'further_notice']]);
    assert.deepEqual(await set(accessory, S.Thermostat, C.TargetTemperature, 22), [['setDerogation', 22, 'further_notice']]);
});
await check('electric heater (Atlantic): every temperature is a level, also with own comfort and eco temperatures', async () => {
    platform.devicesConfig.AtlanticElectricalHeater = { key: 'AtlanticElectricalHeater', comfort: 22, eco: 17 };
    try {
        const { accessory, device } = await setup('HeatingSystem', 'AtlanticElectricalHeater', ['setHeatingLevel'], [['io:TargetHeatingLevelState', 'comfort']]);
        assert.deepEqual(thermostat(accessory), [HEATING.HEAT, HEATING.HEAT, 22]);
        for (const [temperature, level] of [[7, 'frostprotection'], [12, 'frostprotection'], [13, 'eco'], [17, 'eco'], [18, 'comfort'], [20, 'comfort'], [21, 'comfort'], [22, 'comfort']]) {
            assert.deepEqual(await set(accessory, S.Thermostat, C.TargetTemperature, temperature), [['setHeatingLevel', level]], `${temperature} °C`);
        }
        await report(device, { 'io:TargetHeatingLevelState': 'eco' });
        assert.deepEqual(thermostat(accessory).slice(1), [HEATING.COOL, 17]);
    } finally {
        delete platform.devicesConfig.AtlanticElectricalHeater;
    }
});
await check('water heater (Atlantic io): modes, temperatures and boost', async () => {
    const { accessory, device } = await setup('WaterHeatingSystem', 'DomesticHotWaterProduction', ['setDHWMode', 'setAbsenceMode', 'setBoostMode', 'setWaterTargetTemperature'],
        [['io:DHWModeState', 'autoMode'], ['io:DHWAbsenceModeState', 'off'], ['io:DHWBoostModeState', 'off'], ['io:MiddleWaterTemperatureState', 48.5], ['core:WaterTargetTemperatureState', 55]]);
    await new Promise((r) => setTimeout(r, COMPUTED));
    assert.equal(value(accessory, S.Thermostat, C.CurrentTemperature), 48.5);
    assert.deepEqual(thermostat(accessory), [HEATING.AUTO, HEATING.HEAT, 55]);
    assert.deepEqual(await set(accessory, S.Thermostat, C.TargetHeatingCoolingState, HEATING.HEAT), [['setDHWMode', 'manualEcoInactive']]);
    assert.deepEqual(await set(accessory, S.Thermostat, C.TargetTemperature, 58), [['setWaterTargetTemperature', 58]]);
    const boost = accessory.getServiceById(S.Switch, 'boost').getCharacteristic(C.On);
    await report(device, { 'io:DHWBoostModeState': 'on' });
    assert.equal(boost.value, true);
    sent = [];
    await boost.handleSetRequest(false);
    await new Promise((r) => setTimeout(r, 300));
    assert.deepEqual(sent, [['setBoostMode', 'off']]);
});
await check('water heater (Atlantic io): away → off, back on ends the absence', async () => {
    const { accessory } = await setup('WaterHeatingSystem', 'DomesticHotWaterProduction', ['setDHWMode', 'setAbsenceMode', 'setBoostMode'],
        [['io:DHWModeState', 'autoMode'], ['io:DHWAbsenceModeState', 'on']]);
    await new Promise((r) => setTimeout(r, COMPUTED));
    assert.deepEqual(thermostat(accessory).slice(0, 2), [HEATING.OFF, HEATING.OFF]);
    assert.deepEqual(await set(accessory, S.Thermostat, C.TargetHeatingCoolingState, HEATING.AUTO), [['setAbsenceMode', 'off'], ['setDHWMode', 'autoMode']]);
});

// Custom characteristics of the thermostats (shown e.g. in the Eve app)
const custom = (accessory, name) => accessory.getService(S.Thermostat).characteristics.find((c) => c.displayName === name);
const change = async (characteristic, newValue) => {
    sent = [];
    await characteristic.handleSetRequest(newValue).catch(() => {});
    await new Promise((r) => setTimeout(r, 300));
    return sent;
};
await check('heating: failed mode command → mode as before, not the heating state', async () => {
    const { accessory } = await setup('HeatingSystem', 'SomfyThermostat', ['setDerogation', 'exitDerogation'],
        [['core:DerogationActivationState', 'inactive'], ['somfythermostat:HeatingModeState', 'sleepingMode'], ['core:TargetTemperatureState', 16]]);
    await new Promise((r) => setTimeout(r, COMPUTED));
    assert.deepEqual(thermostat(accessory), [HEATING.AUTO, HEATING.COOL, 16]);
    const execute = platform.executeAction;
    let action;
    platform.executeAction = (label, newAction) => {
        action = newAction;
        return execute(label, newAction);
    };
    try {
        await set(accessory, S.Thermostat, C.TargetHeatingCoolingState, HEATING.OFF);
    } finally {
        platform.executeAction = execute;
    }
    action.emit('update', 'FAILED', { failureType: 'TEST' });
    assert.equal(value(accessory, S.Thermostat, C.TargetHeatingCoolingState), HEATING.AUTO);
});
await check('Somfy heating interface (floor heating): modes and temperature', async () => {
    const { accessory, device } = await setup('HeatingSystem', 'SomfyHeatingTemperatureInterface',
        ['setOnOff', 'setOperatingMode', 'setActiveMode', 'setManuAndSetPointModes', 'setComfortTemperature', 'setEcoTemperature'],
        [['core:OnOffState', 'on'], ['ovp:HeatingTemperatureInterfaceOperatingModeState', 'heating'], ['ovp:HeatingTemperatureInterfaceSetPointModeState', 'comfort'],
            ['core:TargetTemperatureState', 21]]);
    await new Promise((r) => setTimeout(r, COMPUTED));
    assert.deepEqual(thermostat(accessory), [HEATING.HEAT, HEATING.HEAT, 21]);
    assert.deepEqual(await set(accessory, S.Thermostat, C.TargetTemperature, 22), [['setComfortTemperature', 22]]);
    assert.deepEqual(await set(accessory, S.Thermostat, C.TargetHeatingCoolingState, HEATING.COOL), [['setOnOff', 'on'], ['setOperatingMode', 'cooling']]);
    await report(device, { 'ovp:HeatingTemperatureInterfaceSetPointModeState': 'eco' });
    assert.deepEqual(await set(accessory, S.Thermostat, C.TargetTemperature, 18), [['setEcoTemperature', 18]]);
    assert.deepEqual(await change(custom(accessory, 'Prog'), true), [['setActiveMode', 'auto']]);
});
await check('electric heater with thermostat (Atlantic): modes, program and temperature', async () => {
    const { accessory, device } = await setup('HeatingSystem', 'AtlanticElectricalHeaterWithAdjustableTemperatureSetpoint',
        ['setOperatingMode', 'setTargetTemperature', 'setDerogatedTargetTemperature'],
        [['core:OperatingModeState', 'basic'], ['io:TargetHeatingLevelState', 'comfort'], ['io:EffectiveTemperatureSetpointState', 20], ['core:TargetTemperatureState', 20]]);
    await new Promise((r) => setTimeout(r, COMPUTED));
    assert.deepEqual(thermostat(accessory), [HEATING.AUTO, HEATING.HEAT, 20]);
    assert.deepEqual(await set(accessory, S.Thermostat, C.TargetTemperature, 21), [['setTargetTemperature', 21]]);
    await report(device, { 'core:OperatingModeState': 'internal', 'io:TargetHeatingLevelState': 'eco', 'io:EffectiveTemperatureSetpointState': 17 }, COMPUTED);
    assert.deepEqual(thermostat(accessory), [HEATING.AUTO, HEATING.COOL, 17]);
    assert.equal(custom(accessory, 'Prog').value, true);
    assert.deepEqual(await set(accessory, S.Thermostat, C.TargetTemperature, 19), [['setDerogatedTargetTemperature', 19]]);
    assert.deepEqual(await set(accessory, S.Thermostat, C.TargetHeatingCoolingState, HEATING.OFF), [['setOperatingMode', 'standby']]);
});
await check('towel dryer (Atlantic): modes, boost and drying', async () => {
    const { accessory, device } = await setup('HeatingSystem', 'AtlanticElectricalTowelDryer', ['setTowelDryerOperatingMode', 'setTargetTemperature',
        'setDerogatedTargetTemperature', 'setTowelDryerTemporaryState', 'setTowelDryerBoostModeDuration', 'setDryingDuration'],
    [['core:OperatingModeState', 'external'], ['io:TargetHeatingLevelState', 'comfort'], ['core:ComfortRoomTemperatureState', 21], ['core:EcoRoomTemperatureState', 3],
        ['io:TowelDryerTemporaryStateState', 'permanentHeating']]);
    await new Promise((r) => setTimeout(r, COMPUTED));
    assert.deepEqual(thermostat(accessory), [HEATING.AUTO, HEATING.HEAT, 21]);
    const [boost, drying] = ['boost', 'drying'].map((name) => accessory.getServiceById(S.Switch, name).getCharacteristic(C.On));
    assert.deepEqual(await change(boost, true), [['setTowelDryerTemporaryState', 'boost'], ['setTowelDryerBoostModeDuration', 10]]);
    assert.deepEqual(await change(drying, true), [['setTowelDryerTemporaryState', 'drying'], ['setDryingDuration', 60]]);
    await report(device, { 'io:TowelDryerTemporaryStateState': 'drying' });
    assert.deepEqual([boost.value, drying.value], [false, true]);
    assert.deepEqual(await set(accessory, S.Thermostat, C.TargetHeatingCoolingState, HEATING.OFF), [['setTowelDryerOperatingMode', 'standby']]);
});
await check('Atlantic Pass APC: heat pump and boiler on / off', async () => {
    const pump = await setup('HeatingSystem', 'AtlanticPassAPCHeatPump', ['setPassAPCOperatingMode'], [['io:PassAPCOperatingModeState', 'cooling']]);
    await new Promise((r) => setTimeout(r, COMPUTED));
    assert.deepEqual(thermostat(pump.accessory).slice(0, 2), [HEATING.COOL, HEATING.COOL]);
    assert.deepEqual(await set(pump.accessory, S.Thermostat, C.TargetHeatingCoolingState, HEATING.OFF), [['setPassAPCOperatingMode', 'stop']]);
    const boiler = await setup('HeatingSystem', 'AtlanticPassAPCBoiler', ['setPassAPCOperatingMode'], [['io:PassAPCOperatingModeState', 'heating']]);
    assert.equal(value(boiler.accessory, S.Switch, C.On), true);
    assert.deepEqual(await set(boiler.accessory, S.Switch, C.On, false), [['setPassAPCOperatingMode', 'stop']]);
});
await check('Atlantic Pass APC zone control: automatic change between heating and cooling', async () => {
    const { accessory, device } = await setup('HeatingSystem', 'AtlanticPassAPCZoneControl', ['setPassAPCOperatingMode', 'setHeatingCoolingAutoSwitch'],
        [['io:PassAPCOperatingModeState', 'heating'], ['core:HeatingCoolingAutoSwitchState', 'on']]);
    await new Promise((r) => setTimeout(r, COMPUTED));
    assert.deepEqual(thermostat(accessory).slice(0, 2), [HEATING.AUTO, HEATING.HEAT]);
    await report(device, { 'core:HeatingCoolingAutoSwitchState': 'off' }, COMPUTED);
    assert.deepEqual(thermostat(accessory).slice(0, 2), [HEATING.HEAT, HEATING.HEAT]);
    assert.deepEqual(await set(accessory, S.Thermostat, C.TargetHeatingCoolingState, HEATING.COOL),
        [['setPassAPCOperatingMode', 'cooling'], ['setHeatingCoolingAutoSwitch', 'off']]);
});
await check('Atlantic Pass APC heating zone: modes, program and derogation', async () => {
    const { accessory, device } = await setup('HeatingSystem', 'AtlanticPassAPCHeatingZone', ['setHeatingOnOffState', 'setPassAPCHeatingMode'],
        [['core:HeatingOnOffState', 'on'], ['io:PassAPCHeatingModeState', 'eco'], ['io:PassAPCHeatingProfileState', 'eco'], ['core:TargetTemperatureState', 17],
            ['core:ComfortHeatingTargetTemperatureState', 20], ['core:EcoHeatingTargetTemperatureState', 17], ['core:DerogatedTargetTemperatureState', 22]]);
    await new Promise((r) => setTimeout(r, COMPUTED));
    assert.deepEqual(thermostat(accessory), [HEATING.AUTO, HEATING.COOL, 17]);
    assert.deepEqual(await set(accessory, S.Thermostat, C.TargetTemperature, 18), [['setEcoHeatingTargetTemperature', 18]]);
    await report(device, { 'io:PassAPCHeatingModeState': 'internalScheduling', 'io:PassAPCHeatingProfileState': 'derogation' }, COMPUTED);
    assert.equal(value(accessory, S.Thermostat, C.TargetTemperature), 22);
    await report(device, { 'core:DerogatedTargetTemperatureState': 23 }, COMPUTED);
    assert.equal(value(accessory, S.Thermostat, C.TargetTemperature), 23);
    assert.deepEqual(await set(accessory, S.Thermostat, C.TargetTemperature, 21),
        [['setDerogatedTargetTemperature', 21], ['setDerogationTime', 1], ['setDerogationOnOffState', 'on']]);
    assert.deepEqual(await set(accessory, S.Thermostat, C.TargetHeatingCoolingState, HEATING.OFF), [['setHeatingOnOffState', 'off']]);
});
await check('Atlantic Pass APC heating and cooling zone: follows the mode of its main device', async () => {
    const { accessory, device } = await setup('HeatingSystem', 'AtlanticPassAPCHeatingAndCoolingZone', ['setHeatingTargetTemperature', 'setCoolingTargetTemperature'],
        [['core:HeatingOnOffState', 'on'], ['core:CoolingOnOffState', 'off'], ['io:PassAPCHeatingModeState', 'manu'], ['io:PassAPCCoolingModeState', 'manu'],
            ['core:HeatingTargetTemperatureState', 21], ['core:CoolingTargetTemperatureState', 25], ['core:TargetTemperatureState', 21], ['core:TemperatureState', 19]]);
    await new Promise((r) => setTimeout(r, COMPUTED));
    assert.deepEqual(thermostat(accessory), [HEATING.AUTO, HEATING.HEAT, 21]);
    assert.deepEqual(await set(accessory, S.Thermostat, C.TargetTemperature, 22), [['setHeatingTargetTemperature', 22]]);
    device.parent = { get: () => 'cooling' };
    await report(device, { 'core:CoolingOnOffState': 'on' }, COMPUTED);
    assert.deepEqual(await set(accessory, S.Thermostat, C.TargetTemperature, 24), [['setCoolingTargetTemperature', 24]]);
    assert.deepEqual(await set(accessory, S.Thermostat, C.TargetHeatingCoolingState, HEATING.OFF), [['setCoolingOnOffState', 'off']]);
});
await check('Atlantic Pass APC water heating: the temperature shown is the one that is changed', async () => {
    const { accessory, device } = await setup('WaterHeatingSystem', 'AtlanticPassAPCDHW', ['setBoostOnOffState'], [['core:DHWOnOffState', 'on'],
        ['io:PassAPCDHWModeState', 'comfort'], ['core:ComfortTargetDHWTemperatureState', 55], ['core:EcoTargetDHWTemperatureState', 45], ['core:TargetDHWTemperatureState', 55]]);
    await new Promise((r) => setTimeout(r, COMPUTED));
    assert.deepEqual(thermostat(accessory), [HEATING.AUTO, HEATING.HEAT, 55]);
    assert.deepEqual(await set(accessory, S.Thermostat, C.TargetTemperature, 56), [['setComfortTargetDHWTemperature', 56]]);
    await report(device, { 'io:PassAPCDHWModeState': 'eco' }, COMPUTED);
    assert.deepEqual(thermostat(accessory), [HEATING.AUTO, HEATING.COOL, 45]);
    assert.deepEqual(await set(accessory, S.Thermostat, C.TargetTemperature, 46), [['setEcoTargetDHWTemperature', 46]]);
});
await check('water heater V2 split (Atlantic): absence and boost are followed', async () => {
    const { accessory, device } = await setup('WaterHeatingSystem', 'DomesticHotWaterProduction', ['setDHWMode', 'setCurrentOperatingMode', 'setTargetTemperature'],
        [['io:DHWModeState', 'autoMode'], ['core:TargetTemperatureState', 54.5], ['io:MiddleWaterTemperatureState', 47], ['io:PowerHeatPumpState', 400], ['io:PowerHeatElectricalState', 0],
            ['core:OperatingModeState', { relaunch: 'off', absence: 'off' }]], 'io:AtlanticDomesticHotWaterProductionV2_SPLIT_IOComponent');
    device.states.find((state) => state.name === 'core:OperatingModeState').type = 11; // object
    await new Promise((r) => setTimeout(r, COMPUTED));
    assert.deepEqual(thermostat(accessory), [HEATING.AUTO, HEATING.HEAT, 54]); // in steps of 2 °C
    const boost = accessory.getServiceById(S.Switch, 'boost').getCharacteristic(C.On);
    device.updateStates([{ name: 'core:OperatingModeState', type: 11, value: { relaunch: 'on', absence: 'off' } }]);
    await new Promise((r) => setTimeout(r, COMPUTED));
    assert.equal(boost.value, true);
    device.updateStates([{ name: 'core:OperatingModeState', type: 11, value: { relaunch: 'off', absence: 'on' } }]);
    await new Promise((r) => setTimeout(r, COMPUTED));
    assert.deepEqual(thermostat(accessory).slice(0, 2), [HEATING.OFF, HEATING.OFF]);
    assert.deepEqual(await set(accessory, S.Thermostat, C.TargetTemperature, 52), [['setTargetTemperature', 52]]);
});
await check('water tank and exterior heating: switch follows the device', async () => {
    const tank = await setup('WaterHeatingSystem', 'DomesticHotWaterTank', ['setForceHeating'], [['io:ForceHeatingState', 'off']]);
    await report(tank.device, { 'io:ForceHeatingState': 'on' });
    const force = tank.accessory.getServiceById(S.Switch, 'boost').getCharacteristic(C.On);
    assert.equal(force.value, true);
    assert.deepEqual(await change(force, false), [['setForceHeating', 'off']]);
    const exterior = await setup('ExteriorHeatingSystem', 'ExteriorHeating', ['on', 'off'], [['core:OnOffState', 'off']]);
    assert.deepEqual(await set(exterior.accessory, S.Switch, C.On, true), [['on']]);
    await report(exterior.device, { 'core:OnOffState': 'on' });
    assert.equal(value(exterior.accessory, S.Switch, C.On), true);
    await report(exterior.device, { 'core:OnOffState': 'off' });
    assert.equal(value(exterior.accessory, S.Switch, C.On), false);
    const dimmer = await setup('ExteriorHeatingSystem', 'DimmerExteriorHeating', ['on', 'off', 'setLevel'], [['core:LevelState', 100]]);
    assert.equal(value(dimmer.accessory, S.Lightbulb, C.On), false);
    assert.deepEqual(await set(dimmer.accessory, S.Lightbulb, C.Brightness, 30), [['setLevel', 70]]);
});

const ARMED = C.SecuritySystemTargetState;
const alarm = (accessory) => [C.SecuritySystemTargetState, C.SecuritySystemCurrentState].map((characteristic) => value(accessory, S.SecuritySystem, characteristic));
await check('alarm system with zones: armed zones are never shown as disarmed', async () => {
    const { accessory, device } = await setup('Alarm', 'StatefulAlarmController', ['alarmOn', 'alarmOff', 'alarmZoneOn'], [['core:ActiveZonesState', '']]);
    assert.deepEqual(alarm(accessory), [ARMED.DISARM, ARMED.DISARM]);
    for (const [zones, shown] of [['A', ARMED.STAY_ARM], ['B', ARMED.NIGHT_ARM], ['A,B,C', ARMED.AWAY_ARM], ['A,B', ARMED.STAY_ARM], ['C', ARMED.STAY_ARM], ['', ARMED.DISARM]]) {
        await report(device, { 'core:ActiveZonesState': zones });
        assert.deepEqual(alarm(accessory), [shown, shown], `zones "${zones}"`);
    }
    for (const [mode, command] of [[ARMED.STAY_ARM, ['alarmZoneOn', 'A']], [ARMED.NIGHT_ARM, ['alarmZoneOn', 'B']], [ARMED.AWAY_ARM, ['alarmOn']], [ARMED.DISARM, ['alarmOff']]]) {
        assert.deepEqual(await set(accessory, S.SecuritySystem, C.SecuritySystemTargetState, mode), [command]);
    }
});
await check('alarm system of the TaHoma box: modes', async () => {
    const { accessory, device } = await setup('Alarm', 'TSKAlarmController', ['alarmOn', 'alarmOff', 'alarmPartial1', 'alarmPartial2'],
        [['internal:CurrentAlarmModeState', 'off'], ['internal:TargetAlarmModeState', 'off']]);
    await report(device, { 'internal:TargetAlarmModeState': 'total' });
    assert.deepEqual(alarm(accessory), [ARMED.AWAY_ARM, ARMED.DISARM]);
    await report(device, { 'internal:CurrentAlarmModeState': 'total' });
    assert.deepEqual(alarm(accessory), [ARMED.AWAY_ARM, ARMED.AWAY_ARM]);
    assert.deepEqual(await set(accessory, S.SecuritySystem, C.SecuritySystemTargetState, ARMED.NIGHT_ARM), [['alarmPartial2']]);
});
// A command that does not finish: the gateway only sends changed states, so nothing would correct what Apple Home shows
async function sendOne(accessory, service, characteristic, to) {
    const actions = [];
    const execute = platform.executeAction;
    platform.executeAction = (label, action) => {
        actions.push(action);
        return Promise.resolve('exec-unfinished');
    };
    try {
        await accessory.getService(service).getCharacteristic(characteristic).handleSetRequest(to);
        await until(() => actions.length > 0);
    } finally {
        platform.executeAction = execute;
    }
    return actions;
}
const UNFINISHED = [['FAILED', { failureType: 'TEST' }], ['TIMED_OUT', null], ['NOT_TRANSMITTED', null]];
const windowOf = (accessory) => [C.CurrentPosition, C.TargetPosition, C.PositionState].map((c) => value(accessory, S.WindowCovering, c));
for (const [end, event] of UNFINISHED) {
    await check(`light and switch: ${end} → shown as before`, async () => {
        for (const [uiClass, widget, states] of [['Light', 'TimedOnOffLight', [['core:OnOffState', 'off']]], ['OnOff', 'StatefulOnOff', [['core:OnOffState', 'off']]],
            ['Light', 'OnOffLight', []], ['OnOff', 'StatelessOnOff', []]]) {
            const { accessory } = await setup(uiClass, widget, ['on', 'off'], states);
            const [action] = await sendOne(accessory, S.Switch, C.On, true);
            action.emit('update', 'IN_PROGRESS');
            action.emit('update', end, event);
            assert.equal(Boolean(value(accessory, S.Switch, C.On)), false, `${widget} ${states.length}`);
        }
    });
    await check(`dimmable light: ${end} → brightness shown as before`, async () => {
        const { accessory } = await setup('Light', 'DimmerLight', ['on', 'off', 'setIntensity'], [['core:OnOffState', 'on'], ['core:LightIntensityState', 80]]);
        const [action] = await sendOne(accessory, S.Lightbulb, C.Brightness, 20);
        action.emit('update', end, event);
        assert.equal(value(accessory, S.Lightbulb, C.Brightness), 80);
    });
    await check(`roller shutter and awning: ${end} → target is the position, not moving`, async () => {
        for (const [uiClass, widget, states] of [
            ['RollerShutter', 'PositionableRollerShutter', [['core:ClosureState', 0], ['core:TargetClosureState', 0]]],
            ['RollerShutter', 'PositionableRollerShutter', [['core:ClosureState', 0]]],
            ['Awning', 'PositionableHorizontalAwning', [['core:DeploymentState', 100], ['core:ClosureState', 100], ['core:TargetClosureState', 100]]],
            ['Awning', 'PositionableHorizontalAwningUno', [['core:TargetClosureState', 100]]]]) {
            const { accessory } = await setup(uiClass, widget, ['setClosure', 'setDeployment'], states);
            const [action] = await sendOne(accessory, S.WindowCovering, C.TargetPosition, 0);
            action.emit('update', 'IN_PROGRESS');
            action.emit('update', end, event);
            await new Promise((r) => setTimeout(r, 400));
            assert.deepEqual(windowOf(accessory), [100, 100, C.PositionState.STOPPED], `${widget} ${states.length}`);
        }
    });
}
const shutter = () => setup('RollerShutter', 'PositionableRollerShutter', ['setClosure'], [['core:ClosureState', 0], ['core:TargetClosureState', 0]]);
await check('roller shutter: blocked on the way → target follows the position until the gateway reports a new target', async () => {
    const { accessory, device } = await shutter();
    const [action] = await sendOne(accessory, S.WindowCovering, C.TargetPosition, 0);
    await report(device, { 'core:TargetClosureState': 100 });
    action.emit('update', 'FAILED', { failureType: 'TEST' });
    await report(device, { 'core:ClosureState': 40 }, 400);
    assert.deepEqual(windowOf(accessory).slice(0, 2), [60, 60]);
    // moved with the remote control afterwards
    await report(device, { 'core:TargetClosureState': 0 });
    assert.deepEqual(windowOf(accessory).slice(0, 2), [60, 100]);
    await report(device, { 'core:ClosureState': 0 });
    assert.deepEqual(windowOf(accessory).slice(0, 2), [100, 100]);
});
await check('roller shutter: target and failure in the same answer of the gateway → target is the position', async () => {
    const { accessory, device } = await shutter();
    const [action] = await sendOne(accessory, S.WindowCovering, C.TargetPosition, 0);
    device.updateStates([{ name: 'core:TargetClosureState', type: 1, value: 100 }]);
    action.emit('update', 'FAILED', { failureType: 'TEST' });
    await new Promise((r) => setTimeout(r, 500));
    assert.deepEqual(windowOf(accessory).slice(0, 2), [100, 100]);
});
await check('roller shutter: a new command after a failed one shows its own target', async () => {
    const { accessory, device } = await shutter();
    const [failed] = await sendOne(accessory, S.WindowCovering, C.TargetPosition, 0);
    failed.emit('update', 'FAILED', { failureType: 'TEST' });
    const [next] = await sendOne(accessory, S.WindowCovering, C.TargetPosition, 40);
    next.emit('update', 'IN_PROGRESS');
    await report(device, { 'core:TargetClosureState': 60, 'core:ClosureState': 30 });
    assert.deepEqual(windowOf(accessory).slice(0, 2), [70, 40]);
    await report(device, { 'core:ClosureState': 60 });
    next.emit('update', 'COMPLETED', {});
    assert.deepEqual(windowOf(accessory), [40, 40, C.PositionState.STOPPED]);
});
await check('light and roller shutter: a replaced command that fails does not change what the new one shows', async () => {
    const { accessory } = await shutter();
    const [first] = await sendOne(accessory, S.WindowCovering, C.TargetPosition, 0);
    const [second] = await sendOne(accessory, S.WindowCovering, C.TargetPosition, 30);
    second.emit('update', 'IN_PROGRESS');
    first.emit('update', 'FAILED', { failureType: 'CMDCANCELLED' });
    await new Promise((r) => setTimeout(r, 400));
    assert.deepEqual(windowOf(accessory), [100, 30, C.PositionState.DECREASING]);
    const { accessory: light } = await setup('Light', 'TimedOnOffLight', ['on', 'off'], [['core:OnOffState', 'off']]);
    const [on] = await sendOne(light, S.Switch, C.On, false);
    await sendOne(light, S.Switch, C.On, true);
    on.emit('update', 'FAILED', { failureType: 'CMDCANCELLED' });
    assert.equal(value(light, S.Switch, C.On), true);
});
await check('roller shutter and awning: a late target of the movement before does not move the slider back', async () => {
    const target = (device, v) => device.updateStates([{ name: 'core:TargetClosureState', type: 1, value: v }]);
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    for (const [uiClass, widget, commands, reported] of [['RollerShutter', 'PositionableRollerShutter', ['setClosure'], (v) => 100 - v],
        ['Awning', 'PositionableHorizontalAwning', ['setDeployment'], (v) => v]]) {
        const { accessory, device } = await setup(uiClass, widget, commands, [['core:ClosureState', reported(100)], ['core:TargetClosureState', reported(100)]]);
        const shown = () => value(accessory, S.WindowCovering, C.TargetPosition);
        const [first] = await sendOne(accessory, S.WindowCovering, C.TargetPosition, 0);
        first.emit('update', 'IN_PROGRESS', {});
        // New position, not sent yet: the slider waits for 500 ms
        const request = sendOne(accessory, S.WindowCovering, C.TargetPosition, 19);
        target(device, reported(0));
        await wait(200);
        assert.equal(shown(), 19, uiClass + ' before it is sent');
        const [second] = await request;
        // Sent, but not started; the movement before is cancelled
        target(device, reported(1));
        second.emit('update', 'TRANSMITTED', {});
        first.emit('update', 'FAILED', { failureType: 'CMDCANCELLED' });
        await wait(500);
        assert.equal(shown(), 19, uiClass + ' before it starts');
        // Started: the reported target counts again, e.g. stopped with the remote control
        second.emit('update', 'IN_PROGRESS', {});
        target(device, reported(19));
        await wait(150);
        assert.equal(shown(), 19);
        second.emit('update', 'COMPLETED', {});
        target(device, reported(42));
        await wait(150);
        assert.equal(shown(), 42, uiClass + ' stopped with the remote control');
        // A fully open / closed request is sent at once and ends the waiting of a slider
        const [third] = await sendOne(accessory, S.WindowCovering, C.TargetPosition, 100);
        third.emit('update', 'COMPLETED', {});
        target(device, reported(60));
        await wait(150);
        assert.equal(shown(), 60, uiClass + ' remote control afterwards');
    }
});
await check('roller shutter: stopped somewhere else than requested → the position is the target, not without feedback', async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const states = (device, ...list) => device.updateStates(list.map(([name, value]) => ({ name, type: 1, value })));
    for (const order of ['completed first', 'completed last', 'no feedback']) {
        const { accessory, device } = await setup('RollerShutter', 'PositionableRollerShutter', ['setClosure'],
            [['core:ClosureState', 51], ['core:TargetClosureState', 51], ['core:MovingState', false]]);
        const shown = () => windowOf(accessory).slice(0, 2);
        const [action] = await sendOne(accessory, S.WindowCovering, C.TargetPosition, 14);
        action.emit('update', 'IN_PROGRESS', {});
        if (order === 'no feedback') {
            action.emit('update', 'COMPLETED', {});
            await wait(500);
            assert.deepEqual(shown(), [49, 14], order);
            continue;
        }
        states(device, ['core:TargetClosureState', 86], ['core:MovingState', true]);
        await wait(150);
        if (order === 'completed first') {
            action.emit('update', 'COMPLETED', {});
        }
        // The position may arrive after the end of the movement
        states(device, ['core:MovingState', false]);
        await wait(500);
        states(device, ['core:ClosureState', 100]);
        await wait(150);
        if (order === 'completed last') {
            assert.deepEqual(shown(), [0, 14], 'the command is still running');
            action.emit('update', 'COMPLETED', {});
            await wait(400);
        }
        assert.deepEqual(shown(), [0, 0], order);
        // The next movement is shown as usual
        const [next] = await sendOne(accessory, S.WindowCovering, C.TargetPosition, 30);
        next.emit('update', 'IN_PROGRESS', {});
        states(device, ['core:TargetClosureState', 70], ['core:MovingState', true]);
        await wait(500);
        assert.deepEqual(shown(), [0, 30], order);
    }
});
await check('blinds on a roller shutter motor: 2 % back at positions in between only, also with "reverse"', async () => {
    for (const reverse of [false, true]) {
        platform.devicesConfig.VenetianBlind = { key: 'VenetianBlind', blindsOnRollerShutter: true, reverse };
        try {
            for (const [position, back] of [[30, reverse ? 32 : 68], [0, undefined], [100, undefined]]) {
                const { accessory } = await setup('VenetianBlind', 'PositionableVenetianBlind', ['setClosure', 'open', 'close'], [['core:ClosureState', 50]]);
                const [action] = await sendOne(accessory, S.WindowCovering, C.TargetPosition, position);
                sent = [];
                action.emit('update', 'COMPLETED', {});
                await new Promise((r) => setTimeout(r, 300));
                assert.deepEqual(sent, back === undefined ? [] : [['setClosure', back]], `position ${position}, reverse ${reverse}`);
            }
        } finally {
            delete platform.devicesConfig.VenetianBlind;
        }
    }
});
await check('window handle: low battery', async () => {
    const { accessory } = await setup('WindowHandle', 'ThreeWayWindowHandle', [], [['core:ThreeWayHandleDirectionState', 'closed'], ['core:SensorDefectState', 'lowBattery']]);
    assert.equal(value(accessory, S.ContactSensor, C.StatusLowBattery), 1);
});
await check('light sensor in darkness and new water heater: no warnings of the HAP library', async () => {
    const warnings = [];
    const warn = console.warn;
    console.warn = (...args) => warnings.push(args.join(' '));
    try {
        await setup('LightSensor', 'LuminanceSensor', [], [['core:LuminanceState', 0]]);
        await setup('WaterHeatingSystem', 'DomesticHotWaterProduction', ['setBoostMode'], [['io:DHWModeState', 'autoMode']]);
    } finally {
        console.warn = warn;
    }
    assert.deepEqual(warnings, []);
});
await check('an unexpected error in one device is logged and does not end the child bridge', async () => {
    const uncaught = [];
    const onUncaught = (error) => uncaught.push(error.message);
    process.on('uncaughtException', onUncaught);
    process.on('unhandledRejection', onUncaught);
    const { default: Execution } = await dist('overkiz/models/Execution.js');
    const { default: Action } = await dist('overkiz/models/Action.js');
    const before = logs.length;
    try {
        class Faulty extends (await loadMapper('Light', 'TimedOnOffLight', 'X')) {
            onStateChanged(name, value) {
                if (name === 'core:BrokenState') {
                    throw new Error('TEST broken state');
                }
                super.onStateChanged(name, value);
            }
        }
        const { device } = await setup('Light', 'TimedOnOffLight', ['on', 'off'], [['core:OnOffState', 'off'], ['core:BrokenState', 0]]);
        device.removeAllListeners('states');
        const accessory = new hap.Accessory('Faulty', device.uuid);
        const mapper = new Faulty(platform, accessory, device);
        mapper.build();
        // The faulty state comes first: the state after it is still shown
        device.updateStates([{ name: 'core:BrokenState', type: 1, value: 1 }, { name: 'core:OnOffState', type: 3, value: 'on' }]);
        await new Promise((r) => setTimeout(r, 200));
        assert.equal(value(accessory, S.Switch, C.On), true);
        // Tasks run later, failing right away or as a promise
        mapper.later(() => { throw new Error('TEST later'); }, 0);
        mapper.postpone(async () => { throw new Error('TEST postponed'); });
        await new Promise((r) => setTimeout(r, 600));
        // Result of a command for two devices: the second one is informed as well
        const [first, second] = [new Action('io://1', []), new Action('io://2', [])];
        const execution = new Execution('scene', first);
        execution.addAction(second);
        const errors = [];
        const seen = [];
        first.on('update', () => { throw new Error('TEST listener'); });
        second.on('update', (state) => seen.push(state));
        execution.onStateUpdate('COMPLETED', null, (error) => errors.push(error.message));
        assert.deepEqual([errors, seen], [['TEST listener'], ['COMPLETED']]);
    } finally {
        process.off('uncaughtException', onUncaught);
        process.off('unhandledRejection', onUncaught);
    }
    assert.deepEqual(uncaught, []);
    const errors = logs.splice(before).filter((l) => l.startsWith('ERROR'));
    assert.equal(errors.length, 4, errors.join('\n'));
});
// The failures above are logged on purpose
for (let i = logs.length - 1; i >= 0; i--) {
    if (/(FAILED: (TEST|CMDCANCELLED)|TEST not sent)$/.test(logs[i])) {
        logs.splice(i, 1);
    }
}
await check('no errors in the log', async () => {
    assert.deepEqual(logs.filter((l) => l.startsWith('ERROR')), []);
});

fs.rmSync(storage, { recursive: true, force: true });
console.log(failed ? `Mapper test FAILED (${failed})` : 'Mapper test passed');
process.exit(failed ? 1 : 0);
