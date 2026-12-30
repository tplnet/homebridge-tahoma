// Helpers of the settings page (homebridge-ui/public/setup.js and options.js).
// Usage: node test/settings-page.mjs
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { configLabel, gatewaysOf, isUsed, applyGateway, addAdditionalGateway, missingSettings, describeGatewayError, describeDevices, combineDevices, isGatewayAddress, tokenOf, setToken,
    removeGateway, moveGateway, switchAccess, setAccount,
    newConfigName, addConfiguration, removeAt, configProblems, isUntouched, deviceGroups, describeGroup, hiddenBy, setDeviceHidden, withRemovedKeys, duplicateDeviceKeys, withGatewayPins,
    deviceReportUrl, connectionHeading, settingsHeading } =
    await import(path.join(root, 'homebridge-ui/public/setup.js'));

const { kindChoices, optionsFor, kindOfEntry, setDeviceOption, withDeviceEntries, inheritedOptions, debugOf, debugOfEntry, summarizeEntry, entryChoices, parseLowSpeed, toggleZone, numberProblem, addName } =
    await import(path.join(root, 'homebridge-ui/public/options.js'));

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
const found = { pin: '1234-5678-9012', ip: '192.0.2.10' };
const second = { pin: '2222-3333-4444', ip: '192.0.2.11' };

check('configuration label with and without name', () => {
    assert.equal(configLabel({ name: 'TaHoma', service: 'local' }, 0), 'TaHoma – Local API');
    assert.equal(configLabel({ service: 'somfy_europe' }, 1), 'Configuration 2 – Somfy cloud (Europe)');
    assert.equal(configLabel({ name: 'TaHoma 2' }, 1, true), 'TaHoma 2 – not connected yet', 'nothing chosen yet');
});
check('gateways of a configuration: first and additional ones (local), the account (cloud)', () => {
    const config = { service: 'local', user: '192.0.2.10', additionalGateways: [{ gateway: ' 192.0.2.11 ', token: 't' }, { token: 'x' }] };
    assert.deepEqual(gatewaysOf(config).map((g) => [g.role, g.address]), [['first', '192.0.2.10'], ['additional', '192.0.2.11']]);
    assert.deepEqual(gatewaysOf({ service: 'somfy_europe', user: 'a@example.com', additionalGateways: [{ gateway: 'x' }] })
        .map((g) => g.role), ['cloud']);
});
check('a found gateway is used as first gateway with its IP address or PIN, the alias is removed', () => {
    const config = { name: 'TaHoma', service: 'somfy_europe', gateway: 'old', password: 'token' };
    assert.deepEqual(applyGateway(config, found),
        { name: 'TaHoma', service: 'local', user: '192.0.2.10', password: 'token', gatewayPin: '1234-5678-9012' }, 'IP address with its PIN');
    const byPin = applyGateway({ ...config, gatewayPin: '9999-9999-9999' }, found, 'pin');
    assert.equal(byPin.user, '1234-5678-9012');
    assert.ok(!('gatewayPin' in byPin), 'no extra gateway PIN when the PIN is the gateway');
    assert.equal(config.gateway, 'old', 'the original config is not changed');
});
check('a found gateway is added as further gateway once, empty form entries are dropped', () => {
    const config = { service: 'local', user: '192.0.2.10', password: 't', additionalGateways: [{}] };
    const result = addAdditionalGateway(config, second);
    assert.deepEqual(result.additionalGateways, [{ gateway: '192.0.2.11', token: '', pin: '2222-3333-4444' }]);
    assert.equal(addAdditionalGateway(result, second), result, 'not added twice');
    assert.equal(addAdditionalGateway(result, found), result, 'the first gateway is not added again');
    assert.equal(isUsed(result, { pin: '2222-3333-4444', ip: '192.0.2.99' }), false);
    assert.equal(isUsed({ service: 'local', user: '2222-3333-4444' }, second), true, 'matched by PIN');
});
check('after a connection test, gateways given by IP address get the PIN they reported (once, only on success)', () => {
    const config = { service: 'local', user: '192.0.2.10', password: 't',
        additionalGateways: [{ gateway: '192.0.2.11', token: 't2' }, { gateway: '2222-3333-4444', token: 't3' }] };
    const check = { gateways: [
        { label: 'Gateway 192.0.2.10', ok: true, pin: '1234-5678-9012' },
        { label: 'Gateway 192.0.2.11', ok: true, pin: '5555-6666-7777' },
        { label: 'Gateway 2222-3333-4444', ok: true, pin: '2222-3333-4444' }] };
    const { config: pinned, added } = withGatewayPins(config, check);
    assert.equal(pinned.gatewayPin, '1234-5678-9012');
    assert.equal(pinned.additionalGateways[0].pin, '5555-6666-7777');
    assert.ok(!('pin' in pinned.additionalGateways[1]), 'a gateway given by its PIN needs none');
    assert.deepEqual(added, ['1234-5678-9012', '5555-6666-7777']);
    assert.equal(withGatewayPins(pinned, check).added.length, 0, 'an existing PIN is kept');
    const failed = { gateways: [{ label: 'Gateway 192.0.2.10', ok: false, pin: '1234-5678-9012' }] };
    assert.equal(withGatewayPins({ service: 'local', user: '192.0.2.10' }, failed).added.length, 0, 'not after a failed test');
    assert.equal(withGatewayPins({ service: 'somfy_europe', user: 'a@example.com' }, check).added.length, 0, 'not with the cloud');
});
check('missing settings are reported before a test', () => {
    assert.match(missingSettings({ service: 'local' }), /PIN or IP/);
    assert.match(missingSettings({ service: 'local', user: '192.0.2.10' }), /token/);
    assert.equal(missingSettings({ service: 'local', gateway: '192.0.2.10', token: 't' }), undefined);
    assert.match(missingSettings({ service: 'local', user: '192.0.2.10', password: 't', additionalGateways: [{ gateway: '192.0.2.11' }] }),
        /additional gateway 192\.0\.2\.11/);
    assert.match(missingSettings({ service: 'somfy_europe', user: 'a@example.com' }), /Somfy account/);
});
check('devices of all gateways: counted once, hidden ones separately, none from a failed gateway', () => {
    const [a, b, c] = ['A', 'B', 'C'].map((name) => ({ id: name, label: name, name }));
    assert.deepEqual(combineDevices([{ ok: true, devices: [a, b] }, undefined, { ok: false, devices: [c] }, { ok: true, devices: [b] }]), [a, b]);
    assert.equal(describeDevices([a, b, c], {}), '3 devices appear in Apple Home');
    assert.equal(describeDevices([a, b], { exclude: ['B'] }), '1 device appears in Apple Home, 1 hidden');
});
check('a rejected token is explained, other errors are shown as they are', () => {
    assert.match(describeGatewayError('Error 401 Not authenticated (RESOURCE_ACCESS_DENIED)'), /does not accept this token/);
    assert.equal(describeGatewayError('Gateway not reachable'), 'Gateway not reachable');
});
check('address of a gateway: IPv4 address or PIN', () => {
    assert.deepEqual(['192.168.1.10', '1234-5678-9012', '300.1.1.1', 'tahoma', ''].map(isGatewayAddress), [true, true, false, false, false]);
});
check('tokens: read and set for the first and the additional gateways, the alias is replaced', () => {
    const config = { service: 'local', gateway: '192.0.2.10', token: ' t1 ', additionalGateways: [{ gateway: '192.0.2.11', token: 't2', pin: '2222-3333-4444' }] };
    assert.equal(tokenOf(config, '192.0.2.10'), 't1');
    assert.equal(tokenOf(config, '192.0.2.11'), 't2');
    assert.equal(tokenOf(config, '192.0.2.12'), '');
    const first = setToken(config, '192.0.2.10', 'new');
    assert.equal(first.password, 'new');
    assert.ok(!('token' in first));
    assert.deepEqual(setToken(config, '192.0.2.11', 'new').additionalGateways, [{ gateway: '192.0.2.11', token: 'new', pin: '2222-3333-4444' }]);
});
check('removing a gateway: the next one takes the place of the first, an empty list disappears', () => {
    const config = { name: 'TaHoma', service: 'local', user: '192.0.2.10', password: 't1', gatewayPin: '1234-5678-9012',
        additionalGateways: [{ gateway: '192.0.2.11', token: 't2', pin: '2222-3333-4444' }] };
    assert.deepEqual(removeGateway(config, '192.0.2.11'),
        { name: 'TaHoma', service: 'local', user: '192.0.2.10', password: 't1', gatewayPin: '1234-5678-9012' });
    assert.equal(moveGateway(config, '192.0.2.10', '192.0.2.20').user, '192.0.2.20');
    assert.equal(moveGateway(config, '192.0.2.11', '192.0.2.21').additionalGateways[0].gateway, '192.0.2.21');
    const next = removeGateway(config, '192.0.2.10');
    assert.deepEqual(next, { name: 'TaHoma', service: 'local', user: '192.0.2.11', password: 't2', gatewayPin: '2222-3333-4444' });
    assert.deepEqual(removeGateway(next, '192.0.2.11'), { name: 'TaHoma', service: 'local' });
});
check('switching between local API and Somfy cloud takes the credentials out and restores them', () => {
    const config = { name: 'TaHoma', service: 'local', user: '192.0.2.10', password: 't', gatewayPin: '1234-5678-9012', pollingPeriod: 2, exclude: ['Garage'] };
    const cloud = switchAccess(config, 'cloud');
    assert.deepEqual(cloud.config, { name: 'TaHoma', service: '', exclude: ['Garage'] }, 'a token is never sent to the cloud, the region is open');
    assert.equal(configLabel(cloud.config, 0), 'TaHoma – Somfy cloud');
    assert.match(missingSettings({ ...cloud.config, user: 'a@example.com', password: 'p' }), /region/, 'not saved without a region');
    const account = setAccount(cloud.config, { service: 'somfy_australia', user: 'a@example.com', password: 'p' });
    const back = switchAccess(account, 'local', cloud.remembered);
    assert.deepEqual(back.config, config);
    assert.deepEqual(switchAccess(back.config, 'cloud', back.remembered).config, account);
    assert.equal(switchAccess(config, 'local').config, config);
});
check('configurations: add with a unique name, remove (the last one stays)', () => {
    const a = { name: 'TaHoma' };
    const b = { name: 'TaHoma 2', _bridge: { username: '0E:00' } };
    assert.equal(newConfigName([a, b]), 'TaHoma 3');
    const added = addConfiguration([a]);
    assert.equal(added[0], a);
    assert.deepEqual(added[1], { platform: 'Tahoma', name: 'TaHoma 2' });
    assert.deepEqual(removeAt([a, b], 0), [b]);
    assert.deepEqual(removeAt([a], 0), [a], 'the last configuration is kept');
});
check('removed keys are sent as undefined, so that the Homebridge UI (which copies over the old configuration) drops them', () => {
    const before = [{ platform: 'Tahoma', name: 'A', devicesConfig: [{ key: 'Flur' }], additionalGateways: [{ gateway: 'x' }] }, { platform: 'Tahoma', name: 'B' }];
    const after = [{ platform: 'Tahoma', name: 'A' }, { platform: 'Tahoma', name: 'B', exclude: ['io'] }];
    const sent = withRemovedKeys(before, after);
    assert.ok('devicesConfig' in sent[0] && sent[0].devicesConfig === undefined);
    assert.ok('additionalGateways' in sent[0] && sent[0].additionalGateways === undefined);
    assert.deepEqual(JSON.parse(JSON.stringify(sent)), after, 'saved as JSON the removed keys are gone');
    assert.ok(!('devicesConfig' in after[0]), 'the configurations themselves are not changed');
    // a configuration moving up after the first one was removed: the keys of the old first one are cleared
    assert.deepEqual(JSON.parse(JSON.stringify(withRemovedKeys(before, [after[1]]))), [after[1]]);
    assert.ok('devicesConfig' in withRemovedKeys(before, [after[1]])[0]);
});
check('saving is blocked while a configuration misses required settings', () => {
    assert.deepEqual(configProblems([{ name: 'TaHoma', service: 'local', user: '192.0.2.10', password: 't' }]), []);
    const problems = configProblems([
        { name: 'TaHoma', service: 'local', user: '192.0.2.10', password: 't' },
        { name: 'TaHoma 2', service: 'somfy_europe', user: '', password: '' },
        { service: 'local', user: '192.0.2.11' },
    ]);
    assert.equal(problems.length, 3);
    assert.match(problems[0], /^TaHoma 2: .*Somfy account/);
    assert.match(problems[1], /^Configuration 3: enter a name/);
    assert.match(problems[2], /^Configuration 3: .*token/);
    assert.deepEqual(configProblems([{ name: 'TaHoma', service: 'local' }], 0), [], 'not while it is being connected');
    // nothing chosen yet: no message about a Somfy account
    const [untouched] = configProblems([{ platform: 'Tahoma', name: 'TaHoma 2' }]);
    assert.match(untouched, /^TaHoma 2: not connected yet/);
    assert.equal(isUntouched({ name: 'TaHoma' }), true);
    assert.equal(isUntouched({ name: 'TaHoma', user: 'user@example.com' }), false, 'older configuration without a service');
    assert.equal(isUntouched({ name: 'TaHoma', service: '' }), false);
});
check('saving is blocked while a device name or type appears twice under Settings for single devices', () => {
    const config = { name: 'TaHoma', service: 'local', user: '192.0.2.10', password: 't',
        devicesConfig: [{ key: 'Flur', lowSpeed: true }, { key: 'Küche' }, { key: ' Flur ', debug: true }, { key: '' }, {}] };
    assert.deepEqual(duplicateDeviceKeys(config), ['Flur']);
    assert.deepEqual(duplicateDeviceKeys({ devicesConfig: [{ key: 'Flur' }, { key: 'flur' }] }), [], 'names are compared as the plugin does (exact)');
    const problems = configProblems([config]);
    assert.equal(problems.length, 1);
    assert.match(problems[0], /^TaHoma: "Flur" appears more than once/);
});
const shutter = { label: 'Büro kl.', name: 'Büro kl', uiClass: 'RollerShutter', widget: 'PositionableRollerShutter',
    controllableName: 'io:RollerShutterGenericIOComponent', protocol: 'io' };
check('device list: hidden by its name (TaHoma or Apple Home name, also in an entry with several names) or by type/protocol', () => {
    assert.equal(hiddenBy({}, shutter), undefined);
    assert.deepEqual(hiddenBy({ exclude: ['Büro kl'] }, shutter), { entry: 'Büro kl', byName: true });
    assert.deepEqual(hiddenBy({ exclude: ['"Garage", "Büro kl."'] }, shutter), { entry: 'Büro kl.', byName: true });
    assert.deepEqual(hiddenBy({ exclude: ['io'] }, shutter), { entry: 'io', byName: false });
    assert.deepEqual(hiddenBy({ exclude: ['RollerShutter'] }, shutter), { entry: 'RollerShutter', byName: false });
});
check('device list: unticking adds the TaHoma name, ticking removes the device\'s names and keeps the others', () => {
    const hidden = setDeviceHidden({ exclude: ['Garage'] }, shutter, true);
    assert.deepEqual(hidden.exclude, ['Garage', 'Büro kl.']);
    assert.equal(setDeviceHidden(hidden, shutter, true), hidden, 'not added twice');
    assert.deepEqual(setDeviceHidden(hidden, shutter, false).exclude, ['Garage']);
    assert.deepEqual(setDeviceHidden({ exclude: ['"Garage", "Büro kl"', 'io'] }, shutter, false).exclude, ['Garage', 'io']);
});
check('device list: a long list is grouped by type, the largest group first', () => {
    const device = (label, uiClass, supported) => ({ label, name: label, uiClass, widget: 'X', controllableName: 'io:X', protocol: 'io', supported });
    const list = [device('Garage', 'GarageDoor'), device('Sensor', 'SomeSensor', false), ...Array.from({ length: 7 }, (_, i) => device('S' + i, 'RollerShutter'))];
    assert.equal(deviceGroups(list.slice(0, 8)), undefined, 'short list');
    assert.equal(deviceGroups(Array.from({ length: 20 }, (_, i) => device('S' + i, 'RollerShutter'))), undefined, 'one type only');
    const groups = deviceGroups(list);
    assert.deepEqual(groups.map((group) => [group.label, group.devices.length]), [['Roller shutters', 7], ['Garage doors', 1], ['SomeSensor', 1]]);
    assert.equal(describeGroup(groups[0].devices, { exclude: ['S1', 'S2'] }), '7 devices, 2 hidden');
    assert.equal(describeGroup(groups[2].devices, {}), '1 device, 1 not supported yet');
});
check('device list: a device type without support is counted separately and can be reported without names or PIN', () => {
    const unknown = { id: 'c', label: 'Mein Gerät', name: 'Mein Gerät', uiClass: 'NewClass', widget: 'NewWidget',
        controllableName: 'io:NewIOComponent', protocol: 'io', supported: false };
    const devices = [{ ...shutter, supported: true }, unknown];
    assert.equal(describeDevices(devices, {}), '1 device appears in Apple Home, 1 not supported yet');
    assert.equal(describeDevices(devices, { exclude: ['Mein Gerät'] }), '1 device appears in Apple Home, 1 hidden');
    const url = new URL(deviceReportUrl(unknown));
    assert.equal(url.searchParams.get('type'), 'NewClass > NewWidget (io:NewIOComponent)');
    assert.ok(!decodeURIComponent(url.href).includes('Mein'));
});
const DEVICES = [
    { id: '1', label: 'Kitchen', name: 'Kitchen', uiClass: 'RollerShutter', widget: 'PositionableRollerShutter', protocol: 'io' },
    { id: '2', label: 'Guest room', name: 'Guest room', uiClass: 'RollerShutter', widget: 'UpDownRollerShutter', protocol: 'rts' },
    { id: '3', label: 'Garage', name: 'Garage', uiClass: 'GarageDoor', widget: 'PositionableGarageDoor', protocol: 'io' },
    { id: '4', label: 'Lamp', name: 'Lamp', uiClass: 'Light', widget: 'DimmerLight', protocol: 'io' },
];
check('device settings: every option of the settings schema can be changed on the page', () => {
    const { schema } = JSON.parse(fs.readFileSync(path.join(root, 'config.schema.json'), 'utf8'));
    const { key: _, ...options } = schema.properties.devicesConfig.items.properties;
    const offered = new Set(kindChoices().flatMap(({ id }) => {
        const shown = optionsFor({ key: 'x' }, id, []);
        return [...shown.main, ...shown.noFeedback, ...shown.all];
    }));
    assert.deepEqual([...offered].sort(), Object.keys(options).sort());
    const page = fs.readFileSync(path.join(root, 'homebridge-ui/public/settings.js'), 'utf8');
    for (const option of offered) {
        assert.match(page, new RegExp('^    ' + option + ': \\{ type:', 'm'), option + ' has a field');
    }
});
check('device settings: kind of device from the found device, the type or the options set', () => {
    assert.equal(kindOfEntry({ key: 'Garage' }, DEVICES), 'door');
    assert.equal(kindOfEntry({ key: 'Lamp' }, DEVICES), 'other');
    assert.equal(kindOfEntry({ key: 'UpDownRollerShutter' }, []), 'cover', 'widget contains its class');
    assert.equal(kindOfEntry({ key: 'PositionableExteriorVenetianBlind' }, []), 'blind', 'the longest match counts');
    assert.equal(kindOfEntry({ key: 'Shed', cyclic: true }, []), 'door');
    assert.equal(kindOfEntry({ key: 'Shed', debug: true }, []), undefined);
    assert.equal(kindOfEntry({ key: 'constructor' }, []), undefined);
});
check('device settings: options set for another kind and unknown ones are still listed', () => {
    const shown = optionsFor({ key: 'Garage', reverse: true, initPosition: 50 }, 'door', DEVICES);
    assert.deepEqual([shown.extra, shown.unknown], [['reverse'], ['initPosition']]);
    assert.equal(shown.noFeedbackApplies, false, 'io reports its state');
    assert.equal(optionsFor({ key: 'RollerShutter' }, 'cover', DEVICES).noFeedbackApplies, true, 'one of them is RTS');
    assert.equal(optionsFor({ key: 'Shed' }, 'door', DEVICES).noFeedbackApplies, undefined);
});
check('device settings: changing an option keeps everything else, the last removed entry removes the setting', () => {
    const config = { platform: 'Tahoma', _bridge: { username: 'x' }, devicesConfig: [{ key: 'Kitchen', initPosition: 50, reverse: true }] };
    assert.deepEqual(setDeviceOption(config, 0, 'reverse', false).devicesConfig, [{ key: 'Kitchen', initPosition: 50 }]);
    assert.deepEqual(setDeviceOption(config, 0, 'movementDuration', 0).devicesConfig[0].movementDuration, 0, '0 is a value');
    assert.deepEqual(withDeviceEntries(config, []), { platform: 'Tahoma', _bridge: { username: 'x' } });
    assert.equal(config.devicesConfig[0].reverse, true, 'the original config is not changed');
});
check('device settings: an option of the type applies until the device sets its own, off is kept then', () => {
    const config = { devicesConfig: [{ key: 'RollerShutter', lowSpeed: true, reverse: true }, { key: 'Kitchen' }, { key: 'PositionableRollerShutter', reverse: false }] };
    const inherited = inheritedOptions(config, { key: 'Kitchen' }, DEVICES);
    assert.deepEqual(inherited, { lowSpeed: { value: true, from: 'RollerShutter' }, reverse: { value: false, from: 'PositionableRollerShutter' } }, 'the model wins over the class');
    assert.deepEqual(inheritedOptions(config, { key: 'RollerShutter' }, DEVICES), {});
    assert.deepEqual(setDeviceOption(config, 1, 'lowSpeed', false).devicesConfig[1], { key: 'Kitchen', lowSpeed: false });
    assert.equal(summarizeEntry({ key: 'Kitchen', lowSpeed: false }), 'low speed off');
});
check('device settings: devices and types to choose from, without the ones that have an entry', () => {
    const choices = entryChoices({ devicesConfig: [{ key: ' Garage ' }, { key: 'GarageDoor' }] }, DEVICES);
    assert.deepEqual(choices, { devices: ['Guest room', 'Kitchen', 'Lamp'], types: [{ type: 'RollerShutter', count: 2 }] });
});
check('device settings: low speed and alarm zones', () => {
    assert.deepEqual(parseLowSpeed('6:30-22:00'), { mode: 'times', from: '06:30', to: '22:00' });
    assert.equal(parseLowSpeed(true).mode, 'always');
    assert.equal(parseLowSpeed(undefined).mode, 'off');
    assert.equal(toggleZone('A', 'C', true), 'A,C');
    assert.equal(toggleZone('C,A', 'B', true), 'A,B,C');
    assert.equal(toggleZone('A', 'A', false), undefined, 'no zone: default');
});
check('numbers: empty uses the default, limits and whole numbers are checked', () => {
    assert.equal(numberProblem('', { minimum: 1 }), undefined);
    assert.equal(numberProblem('0', { minimum: 1 }), 'At least 1.');
    assert.equal(numberProblem('101', { maximum: 100 }), 'At most 100.');
    assert.equal(numberProblem('1.5', { integer: true }), 'Enter a whole number.');
    assert.equal(numberProblem('19.5', {}), undefined);
});
check('debug log of a device: on, off, not set, by type, own entry first', () => {
    const [kitchen, bath] = ['Kitchen', 'Bath'].map((label, index) => ({ id: 'id' + index, label, name: label, uiClass: 'RollerShutter', widget: 'PositionableRollerShutter' }));
    const on = (...devicesConfig) => [kitchen, bath].map((device) => debugOf({ devicesConfig }, device));
    assert.deepEqual([kitchen, bath].map((device) => debugOf({}, device)), [false, false]);
    assert.deepEqual(on({ key: 'Kitchen', debug: true }), [true, false]);
    assert.deepEqual(on({ key: 'Kitchen', debug: false }, { key: 'Bath', reverse: true }), [false, false]);
    assert.deepEqual(on({ key: ' RollerShutter ', debug: true }), [true, true]);
    assert.deepEqual(on({ key: 'Bath', debug: false }, { key: 'RollerShutter', debug: true }), [true, false]);
    assert.deepEqual(on({ key: 'RollerShutter', debug: true }, { key: 'PositionableRollerShutter', debug: false }), [false, false]);
    assert.deepEqual(on({ key: 'id1', debug: true }), [false, true]);
    assert.deepEqual(on({ key: 'Kitchen', debug: true }, { key: 'Kitchen', reverse: true }), [false, false], 'the plugin only uses the last entry');
    assert.deepEqual(on({ key: 'Kitchen', debug: 'true' }), [false, false], 'like the plugin');
    // the debug log for all devices is shown at "Advanced"
    assert.equal(debugOf({ debug: true }, kitchen), false);
});
check('debug log of an entry: device, type, unknown name', () => {
    const devices = [{ id: 'id0', label: 'Kitchen', name: 'Kitchen', uiClass: 'RollerShutter', widget: 'PositionableRollerShutter' }];
    const type = { key: 'RollerShutter', debug: true };
    const own = { key: 'Kitchen', reverse: true };
    assert.equal(debugOfEntry({ devicesConfig: [type, own] }, type, devices), true);
    assert.equal(debugOfEntry({ devicesConfig: [type, own] }, own, devices), true);
    assert.equal(debugOfEntry({ devicesConfig: [type, { ...own, debug: false }] }, { ...own, debug: false }, devices), false);
    assert.equal(debugOfEntry({ devicesConfig: [own] }, own, devices), false);
    assert.equal(debugOfEntry({}, { key: 'Shed', debug: true }, []), true);
    assert.equal(debugOfEntry({}, { key: 'Shed' }, []), false);
    // the label replaces the grey text
    assert.equal(summarizeEntry({ key: 'Kitchen', debug: true }), '');
    assert.equal(summarizeEntry({ key: 'Kitchen', debug: true, reverse: true }), 'reversed');
    assert.equal(summarizeEntry({ key: 'Kitchen', debug: false }), 'debug log off');
});
check('names are added once', () => {
    assert.deepEqual(addName(['io'], ' io '), ['io']);
    assert.deepEqual(addName(undefined, ' Garage '), ['Garage']);
});
check('heading above both tabs', () => {
    const local = { name: 'TaHoma', service: 'local', exclude: ['Office'] };
    const devices = ['Kitchen', 'Office', 'Hall'].map((label, index) => ({ label, name: label, uiClass: 'RollerShutter', supported: index < 2 }));
    const line = (config, options) => Object.values(connectionHeading(config, options)).join(' | ');
    assert.equal(line(local, { state: 'ok', step: 'overview', devices }), 'Your TaHoma is connected | 1 of 3 devices in Apple Home');
    assert.equal(line(local, { state: 'ok', step: 'overview', devices: devices.slice(0, 1) }), 'Your TaHoma is connected | 1 of 1 device in Apple Home');
    assert.equal(line(local, { state: 'checking', step: 'overview', devices }), 'Checking the connection … | Local API');
    assert.equal(line(local, { state: 'failed', step: 'overview' }), 'No connection to your TaHoma | Check the gateway and its token below');
    assert.equal(line(local, { state: 'ok', step: 'add', devices }), 'Add another gateway | Up to three gateways in one home');
    assert.equal(line({}, { state: '', step: 'connect' }), 'Connect your TaHoma | Somfy TaHoma devices in Apple Home');
    const cloud = { name: 'Holiday home', service: 'somfy_europe' };
    assert.equal(line(cloud, { state: '', step: 'overview' }), 'Your TaHoma is set up | Somfy cloud (Europe)');
    assert.equal(line(cloud, { state: 'failed', step: 'overview' }), 'No connection to your TaHoma | Check your Somfy account below');
    assert.equal(line(cloud, { state: 'ok', step: 'overview', homes: 2 }), 'Your TaHoma is connected | Holiday home · Somfy cloud (Europe)');
    assert.deepEqual(settingsHeading(local), { title: 'Homebridge Somfy TaHoma', details: 'Shutters, awnings, gates, lights and heating in Apple Home' });
    assert.match(settingsHeading(cloud, 2).details, /^Holiday home · Shutters/);
});

process.exit(failed ? 1 : 0);
