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
/** Set a characteristic as Apple Home does and return the commands sent (after debounce and batching) */
async function set(accessory, service, characteristic, value) {
    sent = [];
    await accessory.getService(service).getCharacteristic(characteristic).handleSetRequest(value).catch(() => {});
    await new Promise((r) => setTimeout(r, 800));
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
