// Rules that must hold for any input, checked with random values (fast-check). A failure prints the smallest input that
// breaks the rule. To search longer: RUNS=100000 node test/random-values.js
// Usage: npm run build && node test/random-values.js   (.js because OpenSSF Scorecard only looks for fast-check in .js files)
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { parseNameList } from '../dist/configList.js';
import { hapName } from '../dist/hapName.js';
import { shortenPins } from '../dist/logPin.js';
import { conceal, reveal } from '../dist/secret.js';
import { excludeNames, hiddenBy, setDeviceHidden, withRemovedKeys } from '../homebridge-ui/public/setup.js';

const numRuns = Number(process.env.RUNS) || 1000;

async function rule(name, ...args) {
    // await: the assertion of fast-check 5 is asynchronous, without it a failure would go unnoticed
    await fc.assert(fc.property(...args), { numRuns });
    console.log(`PASS  ${name}`);
}

// any text; and text of the characters that have a meaning in names and lists
const special = fc.constantFrom('"', '\'', '“', '”', '„', ',', ' ', 'a', 'B', 'é', '(', ')', '-', '1', '😀', '\n', '\u00a0');
const text = fc.oneof(fc.string({ unit: 'binary' }), fc.string({ unit: 'grapheme' }), fc.string({ unit: special }));
const list = fc.array(text, { maxLength: 4 });
const sorted = (names) => [...names].sort();

// same rule as checkName of HAP-NodeJS
const VALID_NAME = /^[\p{L}\p{N}](?:[\p{L}\p{N}\p{Zs}’'&!._:;()/,-]*[\p{L}\p{N}])?$/u;
await rule('names are valid for Apple Home', text, (label) => assert.match(hapName(label), VALID_NAME));
await rule('a valid name stays as it is', text, (label) => assert.equal(hapName(hapName(label)), hapName(label)));

const digits = fc.integer({ min: 0, max: 9999 }).map((number) => String(number).padStart(4, '0'));
const pin = fc.tuple(digits, digits, digits).map((parts) => parts.join('-'));
const separator = fc.constantFrom(' ', '.', ':', '/', '-', '_', '"', '\'', '(', ')', ',', '\n', '=', '@');
await rule('a gateway PIN is never complete in the normal log', text, separator, pin, separator, text,
    (before, left, value, right, after) => assert.ok(!shortenPins(before + left + value + right + after).includes(value)));

const key = Buffer.alloc(32, 7);
await rule('password and token are the same after encryption', text,
    (value) => assert.equal(reveal(conceal(value, key), key), value));

await rule('lists contain no empty or untrimmed names', list,
    (values) => assert.ok(parseNameList(values).every((name) => name !== '' && name === name.trim())));
await rule('settings page and plugin read the hidden devices the same way', list,
    (exclude) => assert.deepEqual(sorted(excludeNames({ exclude })), sorted(parseNameList(exclude))));

const label = fc.oneof(fc.constantFrom('Kitchen', 'Bath, left', '"Q"', ' X ', 'Büro', ''), text);
const device = fc.record({
    label,
    uiClass: fc.constantFrom('RollerShutter', 'Awning'),
    widget: fc.constantFrom('PositionableRollerShutter', 'PositionableHorizontalAwning'),
    protocol: fc.constantFrom('io', 'rts'),
    controllableName: fc.constant('io:Component'),
}).map((values) => ({ ...values, name: hapName(values.label) }));
const hiddenInPlugin = (config, { label, name }) => {
    const names = parseNameList(config.exclude);
    return names.includes(label) || names.includes(name);
};
await rule('a device can be hidden and shown again', device, (shown) => {
    const hidden = setDeviceHidden({ exclude: [] }, shown, true);
    assert.ok(hiddenBy(hidden, shown), 'hidden on the page');
    assert.ok(hiddenInPlugin(hidden, shown), 'hidden by the plugin');
    const again = setDeviceHidden(hidden, shown, false);
    assert.equal(hiddenBy(again, shown), undefined, 'shown on the page');
    assert.ok(!hiddenInPlugin(again, shown), 'shown by the plugin');
    assert.deepEqual(again.exclude, [], 'nothing left that could hide another device');
});

const config = fc.dictionary(fc.constantFrom('name', 'exclude', 'debug', 'user'), fc.jsonValue({ maxDepth: 2 }));
await rule('removed settings are really removed when the Homebridge UI saves', config, config, (previous, next) => {
    // the Homebridge UI copies the new configuration over the old one
    const [sent] = withRemovedKeys([previous], [next]);
    assert.deepEqual(JSON.parse(JSON.stringify(Object.assign({}, previous, sent))), JSON.parse(JSON.stringify(next)));
});
console.log('Random values test passed');
