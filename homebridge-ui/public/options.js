// Settings of single devices (`devicesConfig`) for the tab "Settings" (no DOM access, tested in test/settings-page.mjs)

/** Device classes (uiClass) by the settings they use: the mapper classes in src/mappers and what they inherit from */
const KIND_OF_CLASS = {
    RollerShutter: 'cover', Awning: 'cover', Curtain: 'cover', ExteriorScreen: 'cover', Pergola: 'cover', Screen: 'cover', Shutter: 'cover',
    SwingingShutter: 'cover', Window: 'cover',
    VenetianBlind: 'blind', ExteriorVenetianBlind: 'blind', AdjustableSlatsRollerShutter: 'blind',
    GarageDoor: 'door', Gate: 'gate',
    Alarm: 'alarm',
    HeatingSystem: 'heating', WaterHeatingSystem: 'heating', ExteriorHeatingSystem: 'heating',
};

const MOVEMENT = ['defaultPosition', 'movementDuration', 'offsetMovementDuration'];

/** `options` always fit, `noFeedback` only has an effect on devices that do not report their state (RTS) */
const KINDS = {
    cover: { label: 'Roller shutter, awning, screen, window or curtain', options: ['reverse', 'lowSpeed'], noFeedback: MOVEMENT },
    blind: { label: 'Venetian or exterior blind', options: ['reverse', 'blindMode', 'blindsOnRollerShutter'], noFeedback: MOVEMENT },
    door: { label: 'Garage door', options: [], noFeedback: ['cyclic', 'cycleDuration'] },
    gate: { label: 'Gate', options: [], noFeedback: ['pedestrianDuration', 'cyclic', 'cycleDuration'] },
    alarm: { label: 'Alarm system', options: ['stayZones', 'nightZones'], noFeedback: [] },
    heating: { label: 'Heating', options: ['derogationDuration', 'comfort', 'eco'], noFeedback: [] },
    other: { label: 'Another device', options: [], noFeedback: [] },
};
const ALL_DEVICES = ['debug'];
const KNOWN = [...new Set(Object.values(KINDS).flatMap((kind) => [...kind.options, ...kind.noFeedback])), ...ALL_DEVICES];

export const kindChoices = () => Object.entries(KINDS).map(([id, kind]) => ({ id, label: kind.label }));

const text = (value) => typeof value === 'string' ? value.trim() : '';
const isSet = (value) => value !== undefined && value !== null && value !== '' && value !== false;

/** The entries of `devicesConfig` that name a device or type */
export function deviceEntries(config) {
    return (Array.isArray(config?.devicesConfig) ? config.devicesConfig : []).filter((entry) => text(entry?.key) !== '');
}

/** Replaces the entries; without any entry the setting is removed */
export function withDeviceEntries(config, entries) {
    const result = { ...config };
    if (entries.length > 0) {
        result.devicesConfig = entries;
    } else {
        delete result.devicesConfig;
    }
    return result;
}

/** Sets one option of an entry; `undefined` or '' removes it */
export function setDeviceOption(config, index, option, value) {
    const entries = deviceEntries(config);
    return withDeviceEntries(config, entries.map((entry, i) => {
        if (i !== index) {
            return entry;
        }
        const result = { ...entry };
        if (value === undefined || value === '') {
            delete result[option];
        } else {
            result[option] = value;
        }
        // switched off: kept as `false` where another entry (e.g. the device type) switches it on, otherwise not needed
        if (value === false && !entries.some((other, j) => j !== index && isSet(other[option]))) {
            delete result[option];
        }
        return result;
    }));
}

const namesOf = (device) => [device.label, device.name];
const typesOf = (device) => [device.uiClass, device.widget];

/** The devices an entry applies to; `byType`: the entry names a type instead of a device */
export function devicesOfEntry(entry, devices) {
    const key = text(entry?.key);
    const named = devices.filter((device) => namesOf(device).includes(key) || device.id === key);
    return named.length > 0 ? { devices: named, byType: false }
        : { devices: devices.filter((device) => typesOf(device).includes(key)), byType: devices.some((device) => typesOf(device).includes(key)) };
}

/**
 * Options a device gets from the entries of its type (class or model) as long as its own entry does not set them:
 * option -> { value, from }, like the plugin combines the entries
 */
export function inheritedOptions(config, entry, devices) {
    const { devices: [device], byType } = devicesOfEntry(entry, devices);
    const result = {};
    if (!device || byType) {
        return result;
    }
    for (const type of typesOf(device)) {
        const { key, ...options } = deviceEntries(config).findLast((other) => text(other.key) === type) ?? {};
        for (const [option, value] of Object.entries(options)) {
            result[option] = { value, from: key.trim() };
        }
    }
    return result;
}

/** Whether the debug log of a single device is on, from its own entry or that of its type, combined like in the plugin */
export function debugOf(config, device) {
    const entries = deviceEntries(config);
    const value = [...typesOf(device), ...namesOf(device), device.id]
        .map((key) => entries.findLast((entry) => text(entry.key) === key)?.debug)
        .findLast((debug) => debug !== undefined);
    return value === true;
}

/** The same for an entry: a device, all devices of a type, or a name without a known device */
export function debugOfEntry(config, entry, devices) {
    const { devices: [device], byType } = devicesOfEntry(entry, devices);
    return device && !byType ? debugOf(config, device) : entry?.debug === true;
}

function kindOfType(type) {
    if (Object.hasOwn(KIND_OF_CLASS, type)) {
        return KIND_OF_CLASS[type];
    }
    // a widget such as UpDownRollerShutter contains its class (the longest match counts: ExteriorVenetianBlind)
    const name = /^[A-Z][A-Za-z0-9]+$/.test(type) && Object.keys(KIND_OF_CLASS).filter((uiClass) => type.includes(uiClass))
        .sort((a, b) => b.length - a.length)[0];
    return name ? KIND_OF_CLASS[name] : undefined;
}

/** Kind of the devices of an entry: from the found devices, the type or the options already set; undefined if unknown */
export function kindOfEntry(entry, devices) {
    const device = devicesOfEntry(entry, devices).devices[0];
    if (device) {
        return KIND_OF_CLASS[device.uiClass] ?? 'other';
    }
    const kind = kindOfType(text(entry?.key));
    if (kind) {
        return kind;
    }
    const set = KNOWN.filter((option) => !ALL_DEVICES.includes(option) && entry?.[option] !== undefined);
    return set.length === 0 ? undefined
        : Object.keys(KINDS).find((id) => set.every((option) => [...KINDS[id].options, ...KINDS[id].noFeedback].includes(option)));
}

/**
 * The options to show for an entry: `main`, `noFeedback` (`noFeedbackApplies`: false if every found device reports its
 * state, true for RTS, undefined if unknown), `extra` (set, but meant for another kind of device) and `unknown` (names of
 * settings only the JSON config knows).
 */
export function optionsFor(entry, kind, devices) {
    const { options, noFeedback } = KINDS[kind] ?? KINDS.other;
    const found = devicesOfEntry(entry, devices).devices;
    const shown = [...options, ...noFeedback, ...ALL_DEVICES];
    const set = Object.keys(entry ?? {}).filter((key) => key !== 'key' && entry[key] !== undefined && !shown.includes(key));
    return {
        main: options,
        noFeedback,
        noFeedbackApplies: found.length === 0 ? undefined : found.some((device) => device.protocol === 'rts'),
        all: ALL_DEVICES,
        extra: set.filter((key) => KNOWN.includes(key)),
        unknown: set.filter((key) => !KNOWN.includes(key)),
    };
}

const SUMMARY = {
    reverse: () => 'reversed',
    lowSpeed: (value) => value === true ? 'low speed' : 'low speed ' + String(value).replace('-', '–'),
    defaultPosition: (value) => 'position ' + value + ' %',
    movementDuration: (value) => value + ' s movement',
    offsetMovementDuration: (value) => value + ' s start delay',
    blindMode: () => 'blind mode',
    blindsOnRollerShutter: () => 'roller shutter motor',
    cyclic: () => 'closes by itself',
    cycleDuration: (value) => 'after ' + value + ' s',
    pedestrianDuration: (value) => 'pedestrian opening ' + value + ' s',
    stayZones: (value) => 'Home: ' + value,
    nightZones: (value) => 'Night: ' + value,
    derogationDuration: (value) => value + ' h temporary',
    comfort: (value) => 'comfort ' + value + ' °C',
    eco: (value) => 'eco ' + value + ' °C',
    debug: () => 'debug log',
};

/** What an entry changes, in a few words; '' if that is only the debug log, which has a label of its own (debugNote) */
export function summarizeEntry(entry) {
    const debug = entry?.debug === true;
    const set = KNOWN.filter((option) => (isSet(entry?.[option]) || entry?.[option] === false) && !(debug && option === 'debug'))
        .map((option) => entry[option] === false ? SUMMARY[option](true) + ' off' : SUMMARY[option](entry[option]));
    const others = Object.keys(entry ?? {}).filter((key) => key !== 'key' && !KNOWN.includes(key));
    return [...set, ...others].join(', ') || (debug ? '' : 'nothing set yet');
}

/** Devices and types that can still get an entry of their own */
export function entryChoices(config, devices) {
    const used = new Set(deviceEntries(config).map((entry) => text(entry.key)));
    const types = [...new Set(devices.map((device) => device.uiClass).filter((uiClass) => KIND_OF_CLASS[uiClass]))].sort();
    return {
        devices: devices.filter((device) => !namesOf(device).some((name) => used.has(name))).map((device) => device.label)
            .filter((label, index, all) => all.indexOf(label) === index).sort((a, b) => a.localeCompare(b)),
        types: types.filter((type) => !used.has(type)).map((type) => ({ type, count: devices.filter((device) => device.uiClass === type).length })),
    };
}

/** Low speed as shown on the page: { mode: 'off' | 'always' | 'times', from, to } */
export function parseLowSpeed(value) {
    const match = /^\s*(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})\s*$/.exec(typeof value === 'string' ? value : '');
    if (match) {
        return { mode: 'times', from: match[1].padStart(2, '0') + ':' + match[2], to: match[3].padStart(2, '0') + ':' + match[4] };
    }
    return { mode: value === true ? 'always' : 'off', from: '22:00', to: '07:00' };
}

const ZONES = ['A', 'B', 'C'];

/** Alarm zones "A,C" as a list */
export const parseZones = (value) => ZONES.filter((zone) => String(value ?? '').toUpperCase().split(/[\s,]+/).includes(zone));

/** Switches one zone on or off; without any zone the default applies (undefined) */
export function toggleZone(value, zone, on) {
    const zones = new Set(parseZones(value));
    if (on) {
        zones.add(zone);
    } else {
        zones.delete(zone);
    }
    return ZONES.filter((name) => zones.has(name)).join(',') || undefined;
}

/** Problem with a number entered by the user, or undefined; an empty field uses the default */
export function numberProblem(value, { minimum, maximum, integer } = {}) {
    if (value === '') {
        return undefined;
    }
    const number = Number(value);
    if (!Number.isFinite(number) || (integer && !Number.isInteger(number))) {
        return integer ? 'Enter a whole number.' : 'Enter a number.';
    }
    if (minimum !== undefined && number < minimum) {
        return 'At least ' + minimum + '.';
    }
    return maximum !== undefined && number > maximum ? 'At most ' + maximum + '.' : undefined;
}

/** Adds a name to a list setting (`exclude`, `exposeScenarios`) once */
export function addName(list, name) {
    const names = (Array.isArray(list) ? list : []).filter((entry) => text(entry) !== '');
    return text(name) === '' || names.some((entry) => text(entry) === text(name)) ? names : [...names, text(name)];
}
