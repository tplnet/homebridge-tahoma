// Low speed (`lowSpeed`) works with every roller shutter that offers setClosureAndLinearSpeed, whatever its widget
// (issue #10: PositionableTiltedRollerShutter), and warns once when the device has no low speed.
// Usage: npm run build && node test/low-speed.mjs
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { default: RollerShutter } = await import(path.join(root, 'dist/mappers/RollerShutter.js'));
const { default: LowSpeedWidget } = await import(path.join(root, 'dist/mappers/RollerShutter/PositionableRollerShutterWithLowSpeedManagement.js'));
const { default: Device } = await import(path.join(root, 'dist/overkiz/models/Device.js'));

const commands = (...names) => names.map((commandName) => ({ commandName, nparams: 1 }));
function mapper(Class, widgetName, commandNames, config) {
    const device = Object.assign(new Device(), {
        label: 'Test shutter', deviceURL: 'io://0000-0000-0000/1',
        definition: { uiClass: 'RollerShutter', widgetName, commands: commands(...commandNames) },
        states: [{ name: 'core:ClosureState', value: 0 }],
    });
    const warnings = [];
    const log = { info() {}, debug() {}, error() {}, warn: (...args) => warnings.push(args.join(' ')) };
    const platform = { log, config: {}, devicesConfig: { 'Test shutter': config } };
    const instance = new Class(platform, { displayName: 'Test shutter' }, device);
    instance.stateless = false;
    instance.applyConfig(config);
    return { instance, warnings };
}
const target = (instance, value) => {
    const command = instance.getTargetCommands(value);
    return [command.name, command.parameters];
};
let checks = 0;

// issue #10: tilted roller shutter with low speed
let { instance, warnings } = mapper(RollerShutter, 'PositionableTiltedRollerShutter', ['setClosure', 'setClosureAndLinearSpeed'], { lowSpeed: true });
assert.deepEqual(target(instance, 0), ['setClosureAndLinearSpeed', [100, 'lowspeed']]); checks++;
assert.equal(warnings.length, 0); checks++;

// same with reverse: reverse is applied to the low speed command
({ instance } = mapper(RollerShutter, 'PositionableTiltedRollerShutter', ['setClosure', 'setClosureAndLinearSpeed'], { lowSpeed: true, reverse: true }));
assert.deepEqual(target(instance, 0), ['setClosureAndLinearSpeed', [0, 'lowspeed']]); checks++;

// lowSpeed not set: normal speed
({ instance } = mapper(RollerShutter, 'PositionableTiltedRollerShutter', ['setClosure', 'setClosureAndLinearSpeed'], {}));
assert.deepEqual(target(instance, 30), ['setClosure', [70]]); checks++;

// device without low speed: normal speed and one warning
({ instance, warnings } = mapper(RollerShutter, 'PositionableRollerShutter', ['setClosure'], { lowSpeed: true }));
assert.deepEqual(target(instance, 0), ['setClosure', [100]]); checks++;
assert.equal(warnings.length, 1); checks++;
assert.match(warnings[0], /lowSpeed is set/); checks++;

// time slot outside of now: normal speed; around now: low speed (also in the first and last minute of an hour)
const h = new Date().getHours();
const pad = (n) => String((n + 24) % 24).padStart(2, '0');
({ instance } = mapper(RollerShutter, 'PositionableTiltedRollerShutter', ['setClosure', 'setClosureAndLinearSpeed'], { lowSpeed: `${pad(h + 2)}:00-${pad(h + 3)}:00` }));
assert.equal(target(instance, 0)[0], 'setClosure'); checks++;
({ instance } = mapper(RollerShutter, 'PositionableTiltedRollerShutter', ['setClosure', 'setClosureAndLinearSpeed'], { lowSpeed: `${pad(h - 1)}:00-${pad(h + 2)}:00` }));
assert.equal(target(instance, 0)[0], 'setClosureAndLinearSpeed'); checks++;

// widget PositionableRollerShutterWithLowSpeedManagement: low speed as before, and reverse now applies too
({ instance } = mapper(LowSpeedWidget, 'PositionableRollerShutterWithLowSpeedManagement', ['setClosure', 'setClosureAndLinearSpeed'], { lowSpeed: true, reverse: true }));
assert.deepEqual(target(instance, 0), ['setClosureAndLinearSpeed', [0, 'lowspeed']]); checks++;

console.log(`Low speed test passed (${checks} checks)`);
