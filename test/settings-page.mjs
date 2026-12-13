// Helpers of the settings page (homebridge-ui/public/setup.js).
// Usage: node test/settings-page.mjs
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { configLabel, gatewaysOf, isUsed, applyGateway, addAdditionalGateway, missingSettings, describeResult, describeInstallation,
    newConfigName, addConfiguration, removeAt, mergeFormChange, configProblems, hiddenBy, setDeviceHidden, withRemovedKeys, duplicateDeviceKeys, withGatewayPins } =
    await import(path.join(root, 'homebridge-ui/public/setup.js'));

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
check('test results are described for the page', () => {
    assert.equal(describeResult({ ok: false, message: 'Token rejected' }).kind, 'danger');
    assert.match(describeResult({ ok: true, message: 'Connected', devices: [{}, {}] }).text, /2 devices/);
    assert.equal(describeInstallation({ gateways: [{ ok: true }, { ok: false }] }).title, 'One gateway failed');
    const devices = [{ label: 'A', name: 'A' }, { label: 'B', name: 'B' }, { label: 'C', name: 'C' }];
    assert.equal(describeInstallation({ gateways: [{ ok: true }], devices }, {}).title, 'Connection works – 3 devices will appear in Apple Home');
    assert.equal(describeInstallation({ gateways: [{ ok: true }], devices }, { exclude: ['B'] }).title,
        'Connection works – 2 devices will appear in Apple Home, 1 hidden');
});
check('configurations: add with a unique name, remove (the last one stays)', () => {
    const a = { name: 'TaHoma' };
    const b = { name: 'TaHoma 2', _bridge: { username: '0E:00' } };
    assert.equal(newConfigName([a, b]), 'TaHoma 3');
    const added = addConfiguration([a]);
    assert.equal(added[0], a);
    assert.deepEqual(added[1], { platform: 'Tahoma', name: 'TaHoma 2', service: 'somfy_europe' });
    assert.deepEqual(removeAt([a, b], 0), [b]);
    assert.deepEqual(removeAt([a], 0), [a], 'the last configuration is kept');
});
check('form changes: form fields replaced (cleared ones removed), platform and child bridge kept', () => {
    const properties = { name: {}, user: {}, pollingPeriod: {}, exclude: {} };
    const config = { platform: 'Tahoma', name: 'TaHoma', user: '192.0.2.10', pollingPeriod: 10, exclude: ['Garage'], _bridge: { username: '0E:00' } };
    assert.deepEqual(mergeFormChange(config, { name: 'Home', user: '192.0.2.10', exclude: [] }, properties),
        { platform: 'Tahoma', _bridge: { username: '0E:00' }, name: 'Home', user: '192.0.2.10', exclude: [] });
});
check('form changes: device entries without a name (the empty entry the form adds) are dropped, an empty list removed', () => {
    const properties = { name: {}, devicesConfig: {} };
    const blank = { reverse: false, lowSpeed: false, debug: false };
    assert.deepEqual(mergeFormChange({ platform: 'Tahoma' }, { name: 'TaHoma', devicesConfig: [blank] }, properties),
        { platform: 'Tahoma', name: 'TaHoma' });
    assert.deepEqual(mergeFormChange({ platform: 'Tahoma' }, { name: 'TaHoma', devicesConfig: [{ key: ' ' }, { key: 'Flur', lowSpeed: true }] }, properties),
        { platform: 'Tahoma', name: 'TaHoma', devicesConfig: [{ key: 'Flur', lowSpeed: true }] });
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
});
check('saving is blocked while a device name or type appears twice under Device specific config', () => {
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
process.exit(failed ? 1 : 0);
