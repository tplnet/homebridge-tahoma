// Helpers of the settings page (no DOM access, tested in test/settings-page.mjs)

export const PLATFORM = 'Tahoma';
export const DEFAULT_NAME = 'TaHoma';

const SERVICE_LABELS = {
    local: 'Local API',
    somfy_europe: 'Somfy cloud (Europe)',
    somfy_australia: 'Somfy cloud (Australia)',
    somfy_north_america: 'Somfy cloud (North America)',
};

/** Somfy cloud services, in the order of the region selection */
export const CLOUD_SERVICES = Object.keys(SERVICE_LABELS).filter((service) => service !== 'local');

export function serviceOf(config) {
    return String(config?.service ?? 'somfy_europe').toLowerCase();
}

export function serviceLabel(config) {
    if (config?.service === '') {
        return 'Somfy cloud'; // chosen on this page, region still open
    }
    return SERVICE_LABELS[serviceOf(config)] ?? serviceOf(config);
}

/**
 * Heading of the Connection tab: title and a line below it. `state` of the connection: 'ok', 'checking', 'failed' or ''
 * (not tested); `step`: 'overview', 'connect' (guided connection) or 'add' (another gateway).
 */
export function connectionHeading(config, { state, step, devices = [], homes = 1 }) {
    const local = serviceOf(config) === 'local';
    const heading = () => {
        if (step === 'add') {
            return ['Add another gateway', 'Up to three gateways in one home'];
        }
        if (step === 'connect') {
            return ['Connect your TaHoma', 'Somfy TaHoma devices in Apple Home'];
        }
        if (state === 'checking') {
            return ['Checking the connection …', serviceLabel(config)];
        }
        if (state === 'failed') {
            return ['No connection to your TaHoma', local ? 'Check the gateway and its token below' : 'Check your Somfy account below'];
        }
        const shown = devices.filter((device) => device.supported !== false && !hiddenBy(config, device)).length;
        return [state === 'ok' ? 'Your TaHoma is connected' : 'Your TaHoma is set up', devices.length > 0
            ? shown + ' of ' + devices.length + (devices.length === 1 ? ' device' : ' devices') + ' in Apple Home' : serviceLabel(config)];
    };
    const [title, details] = heading();
    return { title, details: homePrefix(config, homes) + details };
}

/** Heading of the Settings tab: the plugin */
export function settingsHeading(config, homes = 1) {
    return { title: 'Homebridge Somfy TaHoma', details: homePrefix(config, homes) + 'Shutters, awnings, gates, lights and heating in Apple Home' };
}

/** With several homes the line below the title starts with the name of the home */
function homePrefix(config, homes) {
    const name = String(config?.name ?? '').trim();
    return homes > 1 && name !== '' ? name + ' · ' : '';
}

/** Name of a configuration in the selection; `pending`: added on this page, local API or Somfy cloud not chosen yet */
export function configLabel(config, index, pending = false) {
    const name = typeof config?.name === 'string' && config.name.trim() !== '' ? config.name.trim() : 'Configuration ' + (index + 1);
    return name + ' – ' + (pending ? 'not connected yet' : serviceLabel(config));
}

const additionalOf = (config) => (Array.isArray(config?.additionalGateways) ? config.additionalGateways : [])
    .filter((entry) => typeof entry?.gateway === 'string' && entry.gateway.trim() !== '');

const pinOf = (value) => String(value ?? '').trim() || undefined;

/** The gateways of a configuration: the first one and, with the local API, the additional ones */
export function gatewaysOf(config) {
    const first = config?.user ?? config?.gateway ?? '';
    if (serviceOf(config) !== 'local') {
        return [{ role: 'cloud', address: first, label: 'Somfy cloud' }];
    }
    return [
        { role: 'first', address: String(first).trim(), label: 'Gateway ' + String(first).trim(), pin: pinOf(config.gatewayPin) },
        ...additionalOf(config).map((entry) => ({ role: 'additional', address: entry.gateway.trim(), label: 'Gateway ' + entry.gateway.trim(),
            pin: pinOf(entry.pin) })),
    ];
}

/** True if a found gateway (PIN and IP) is already used by the configuration */
export function isUsed(config, found) {
    return serviceOf(config) === 'local' && gatewaysOf(config).some((gateway) => [found.ip, found.pin].includes(gateway.address));
}

const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;
const PIN = /^\d{4}-\d{4}-\d{4}$/;

/**
 * Uses a found gateway as the first gateway (local API) with its IP address (recommended) or its PIN.
 * With the IP address its PIN is kept as gateway PIN, which binds the connection to this gateway.
 */
export function applyGateway(config, gateway, use = 'ip') {
    const result = { ...config, service: 'local', user: use === 'pin' ? gateway.pin : gateway.ip };
    delete result.gateway;
    if (result.password === undefined && result.token !== undefined) {
        result.password = result.token;
    }
    delete result.token;
    if (use === 'pin' || !gateway.pin) {
        delete result.gatewayPin;
    } else {
        result.gatewayPin = gateway.pin;
    }
    return result;
}

/** Adds a found gateway as an additional gateway (local API); its token is entered afterwards */
export function addAdditionalGateway(config, gateway, use = 'ip') {
    if (isUsed(config, gateway)) {
        return config;
    }
    const entries = Array.isArray(config?.additionalGateways) ? config.additionalGateways.filter((entry) => entry?.gateway || entry?.token) : [];
    const entry = use === 'pin' || !gateway.pin ? { gateway: use === 'pin' ? gateway.pin : gateway.ip, token: '' }
        : { gateway: gateway.ip, token: '', pin: gateway.pin };
    return { ...config, service: 'local', additionalGateways: [...entries, entry] };
}

/** True for the PIN or the IPv4 address of a gateway */
export function isGatewayAddress(value) {
    return PIN.test(value) || (IPV4.test(value) && value.split('.').every((part) => Number(part) <= 255));
}

const isFirst = (config, address) => String(config?.user ?? config?.gateway ?? '').trim() === address;

/** Token of a gateway of the configuration ('' if there is none) */
export function tokenOf(config, address) {
    const token = isFirst(config, address) ? config.password ?? config.token
        : additionalOf(config).find((entry) => entry.gateway.trim() === address)?.token;
    return String(token ?? '').trim();
}

/** Sets the token of a gateway of the configuration */
export function setToken(config, address, token) {
    if (isFirst(config, address)) {
        const result = { ...config, password: token };
        delete result.token;
        return result;
    }
    return { ...config, additionalGateways: additionalOf(config).map((entry) => entry.gateway.trim() === address ? { ...entry, token } : entry) };
}

/** Removes a gateway; if it was the first one, the next one takes its place (the devices keep their IDs) */
export function removeGateway(config, address) {
    const result = { ...config };
    let rest = additionalOf(config);
    if (isFirst(config, address)) {
        for (const key of ['user', 'password', 'gateway', 'token', 'gatewayPin']) {
            delete result[key];
        }
        const [next, ...others] = rest;
        rest = others;
        if (next) {
            result.user = next.gateway.trim();
            result.password = next.token ?? '';
            if (pinOf(next.pin)) {
                result.gatewayPin = next.pin;
            }
        }
    } else {
        rest = rest.filter((entry) => entry.gateway.trim() !== address);
    }
    if (rest.length > 0) {
        result.additionalGateways = rest;
    } else {
        delete result.additionalGateways;
    }
    return result;
}

/** Changes the IP address of a gateway of the configuration (e.g. a new one from the router) */
export function moveGateway(config, address, ip) {
    if (isFirst(config, address)) {
        const result = { ...config, user: ip };
        delete result.gateway;
        return result;
    }
    return { ...config, additionalGateways: additionalOf(config).map((entry) => entry.gateway.trim() === address ? { ...entry, gateway: ip } : entry) };
}

const ACCESS_KEYS = ['service', 'user', 'password', 'gateway', 'token', 'gatewayPin', 'additionalGateways', 'pollingPeriod', 'refreshPeriod'];

/**
 * Switches between local API ('local') and Somfy cloud ('cloud'). The settings that only fit one of them (credentials,
 * update intervals) are taken out and remembered, so that switching back restores them. The region of the Somfy cloud
 * is left open (service ''): the user chooses it, and saving is blocked until then (see missingSettings).
 */
export function switchAccess(config, access, remembered = {}) {
    const from = serviceOf(config) === 'local' ? 'local' : 'cloud';
    if (from === access) {
        return { config, remembered };
    }
    const kept = {};
    const result = { ...config };
    for (const key of ACCESS_KEYS) {
        if (key in result) {
            kept[key] = result[key];
            delete result[key];
        }
    }
    return {
        config: { ...result, service: access === 'local' ? 'local' : '', ...remembered[access] },
        remembered: { ...remembered, [from]: kept },
    };
}

/** Sets region, e-mail address or password of the Somfy account (the names `user` / `password` replace their aliases) */
export function setAccount(config, values) {
    const result = { ...config, ...values };
    if (values.user !== undefined) {
        delete result.gateway;
    }
    if (values.password !== undefined) {
        delete result.token;
    }
    return result;
}

/** Devices of all tested gateways; a device reported by several gateways counts once */
export function combineDevices(results) {
    const devices = new Map();
    for (const device of results.flatMap((result) => result?.ok ? result.devices ?? [] : [])) {
        if (!devices.has(device.id)) {
            devices.set(device.id, device);
        }
    }
    return [...devices.values()];
}

/**
 * After a successful connection test: gateways given by their IP address without a gateway PIN get the PIN they
 * reported, which binds the connection to exactly these gateways. Returns the configuration (unchanged if nothing to add)
 * and the PINs added.
 */
export function withGatewayPins(config, check) {
    if (serviceOf(config) !== 'local' || !Array.isArray(check?.gateways)) {
        return { config, added: [] };
    }
    const pinFor = (address) => {
        const result = check.gateways.find((gateway) => gateway?.label === 'Gateway ' + address);
        return result?.ok && PIN.test(String(result.pin ?? '')) ? result.pin : undefined;
    };
    const added = [];
    let result = config;
    const first = String(config?.user ?? config?.gateway ?? '').trim();
    if (IPV4.test(first) && !String(config.gatewayPin ?? '').trim() && pinFor(first)) {
        result = { ...result, gatewayPin: pinFor(first) };
        added.push(pinFor(first));
    }
    if (Array.isArray(config.additionalGateways)) {
        const entries = config.additionalGateways.map((entry) => {
            const address = String(entry?.gateway ?? '').trim();
            if (IPV4.test(address) && !String(entry.pin ?? '').trim() && pinFor(address)) {
                added.push(pinFor(address));
                return { ...entry, pin: pinFor(address) };
            }
            return entry;
        });
        if (entries.some((entry, index) => entry !== config.additionalGateways[index])) {
            result = { ...result, additionalGateways: entries };
        }
    }
    return { config: result, added };
}

/** True while nothing about the connection has been entered: local API or Somfy cloud is still to be chosen */
export function isUntouched(config) {
    return config?.service === undefined && !(config?.user ?? config?.gateway) && !(config?.password ?? config?.token);
}

/** What is missing before a connection test makes sense, or undefined */
export function missingSettings(config) {
    const user = config?.user ?? config?.gateway;
    const password = config?.password ?? config?.token;
    if (serviceOf(config) === 'local') {
        if (!user) {
            return 'Enter the gateway PIN or IP address, or search for the gateway in the Connection tab.';
        }
        if (!password) {
            return 'Enter the token from the TaHoma app (Developer Mode).';
        }
        const withoutToken = additionalOf(config).find((entry) => !String(entry.token ?? '').trim());
        if (withoutToken) {
            return 'Enter the token of the additional gateway ' + withoutToken.gateway.trim() + '.';
        }
    } else if (config?.service === '') {
        return 'Choose the region of your Somfy account.';
    } else if (!user || !password) {
        return 'Enter the e-mail address and password of your Somfy account.';
    }
    return undefined;
}

/** Error of a gateway test in plain words; other messages of the plugin are readable as they are */
export function describeGatewayError(message) {
    const text = String(message ?? 'Unknown error');
    if (/\b401\b/.test(text)) {
        return 'The gateway does not accept this token. Create a new one in the TaHoma app and copy all of it. Each gateway needs its own token.';
    }
    return text;
}

/** Summary of the device list; hidden and not supported devices are counted separately */
export function describeDevices(devices, config) {
    const visible = devices.filter((device) => !hiddenBy(config, device));
    const hidden = devices.length - visible.length;
    const unsupported = visible.filter((device) => device.supported === false).length;
    const shown = visible.length - unsupported;
    return shown + (shown === 1 ? ' device appears' : ' devices appear') + ' in Apple Home' + (hidden ? ', ' + hidden + ' hidden' : '')
        + (unsupported ? ', ' + unsupported + ' not supported yet' : '');
}

const GROUP_LABELS = {
    RollerShutter: 'Roller shutters', Shutter: 'Shutters', SwingingShutter: 'Swinging shutters', AdjustableSlatsRollerShutter: 'Roller shutters with slats',
    VenetianBlind: 'Venetian blinds', ExteriorVenetianBlind: 'Exterior blinds', Screen: 'Screens', ExteriorScreen: 'Exterior screens', Curtain: 'Curtains',
    Window: 'Windows', Awning: 'Awnings', Pergola: 'Pergolas', GarageDoor: 'Garage doors', Gate: 'Gates', Light: 'Lights', OnOff: 'Switches',
    HeatingSystem: 'Heating', WaterHeatingSystem: 'Water heating', ExteriorHeatingSystem: 'Exterior heating', Alarm: 'Alarm systems', Siren: 'Sirens',
    DoorLock: 'Door locks',
};
const MAX_FLAT_LIST = 8;

/**
 * The devices grouped by type, the largest group first; undefined if the list is short enough without groups. Without
 * a label of its own a type is called as in the log (e.g. "TemperatureSensor").
 */
export function deviceGroups(devices) {
    const groups = new Map();
    for (const device of devices) {
        groups.set(device.uiClass, [...groups.get(device.uiClass) ?? [], device]);
    }
    return devices.length <= MAX_FLAT_LIST || groups.size < 2 ? undefined : [...groups]
        .map(([uiClass, members]) => ({ uiClass, label: GROUP_LABELS[uiClass] ?? uiClass, devices: members }))
        .sort((a, b) => b.devices.length - a.devices.length || a.label.localeCompare(b.label));
}

/** One line about a group, e.g. "16 devices, 1 hidden" */
export function describeGroup(devices, config) {
    const hidden = devices.filter((device) => hiddenBy(config, device)).length;
    const unsupported = devices.filter((device) => !hiddenBy(config, device) && device.supported === false).length;
    return devices.length + (devices.length === 1 ? ' device' : ' devices') + (hidden ? ', ' + hidden + ' hidden' : '')
        + (unsupported ? ', ' + unsupported + ' not supported yet' : '');
}

/** Link to the device report on GitHub with the device type filled in (no names, no gateway PIN) */
export function deviceReportUrl(device) {
    return 'https://github.com/tplnet/homebridge-tahoma/issues/new?template=2_device_report.yml&type='
        + encodeURIComponent(device.uiClass + ' > ' + device.widget + ' (' + device.controllableName + ')');
}

const QUOTES = /^["'\u201C\u201D\u201E\u2018\u2019\u201A]+|["'\u201C\u201D\u201E\u2018\u2019\u201A]+$/g;

/** Without surrounding quotes and spaces, also nested ones (same as in src/configList.ts) */
function cleanName(value) {
    let previous;
    let result = String(value).trim();
    do {
        previous = result;
        result = result.replace(QUOTES, '').trim();
    } while (result !== previous);
    return result;
}

/** Entries of `exclude` like the plugin reads them (one name per entry, "a, b" and quotes accepted) */
export function excludeNames(config) {
    const names = new Set();
    for (const value of Array.isArray(config?.exclude) ? config.exclude : []) {
        if (typeof value !== 'string') {
            continue;
        }
        [value, ...(value.includes(',') ? value.split(',') : [])].map(cleanName).filter((name) => name !== '').forEach((name) => names.add(name));
    }
    return names;
}

/**
 * The `exclude` entry that hides a device, or undefined. `byName` tells whether it is the device's own name
 * (can be undone by switching the device on again) or a type / protocol that hides several devices.
 */
export function hiddenBy(config, device) {
    const names = excludeNames(config);
    for (const key of [device.label, device.name]) {
        if (key && names.has(key)) {
            return { entry: key, byName: true };
        }
    }
    for (const key of [device.uiClass, device.widget, device.controllableName, device.protocol]) {
        if (key && names.has(key)) {
            return { entry: key, byName: false };
        }
    }
    return undefined;
}

/** Hides a device by its name, or shows it again by removing the entries with its name */
export function setDeviceHidden(config, device, hidden) {
    const list = Array.isArray(config?.exclude) ? config.exclude.filter((entry) => typeof entry === 'string') : [];
    if (hidden) {
        if (hiddenBy(config, device)) {
            return config;
        }
        const byLabel = { ...config, exclude: [...list, device.label] };
        // a device without a name (or e.g. only quotes) is hidden by the name it has in Apple Home
        return hiddenBy(byLabel, device) ? byLabel : { ...config, exclude: [...list, device.name] };
    }
    const own = new Set([device.label, cleanName(device.label ?? ''), device.name].filter(Boolean));
    const kept = list.flatMap((entry) => {
        // the whole entry first: the name of a device may contain a comma
        if (own.has(cleanName(entry))) {
            return [];
        }
        if (!entry.includes(',')) {
            return [entry];
        }
        // an entry with several names: keep the other names
        const rest = entry.split(',').map(cleanName).filter((name) => name !== '' && !own.has(name));
        return rest.length > 0 ? rest : [];
    });
    return { ...config, exclude: kept };
}

/**
 * The configurations to hand to the Homebridge UI. The UI does not replace a configuration but copies the new one over
 * the old one (Object.assign), so a key that was removed (e.g. the last entry of a list taken away on the page, or a
 * configuration further down moving up after one was removed) would stay. Such keys are sent as undefined, which
 * removes them when the UI saves.
 */
export function withRemovedKeys(previous, next) {
    return next.map((config, index) => {
        const result = { ...config };
        for (const key of Object.keys(previous?.[index] ?? {})) {
            if (!(key in result)) {
                result[key] = undefined;
            }
        }
        return result;
    });
}

/** Unique name for a new configuration: "TaHoma 2", "TaHoma 3", … */
export function newConfigName(configs) {
    const names = new Set(configs.map((config) => String(config?.name ?? '').trim()));
    let number = configs.length + 1;
    while (names.has(DEFAULT_NAME + ' ' + number)) {
        number++;
    }
    return DEFAULT_NAME + ' ' + number;
}

/** Adds a configuration at the end (e.g. a second home); without a service, the Connection tab asks for it */
export function addConfiguration(configs) {
    return [...configs, { platform: PLATFORM, name: newConfigName(configs) }];
}

/** Removes a configuration; the last one is kept */
export function removeAt(configs, index) {
    return configs.length > 1 ? configs.filter((_, i) => i !== index) : configs;
}

/** Device names or types that appear in more than one entry of `devicesConfig` (only one of them would apply) */
export function duplicateDeviceKeys(config) {
    const seen = new Set();
    const duplicates = new Set();
    for (const entry of Array.isArray(config?.devicesConfig) ? config.devicesConfig : []) {
        const key = typeof entry?.key === 'string' ? entry.key.trim() : '';
        if (key !== '') {
            (seen.has(key) ? duplicates : seen).add(key);
        }
    }
    return [...duplicates];
}

/**
 * Problems that prevent saving, one text per configuration (the Homebridge UI itself does not check a custom page): missing name, gateway / account or token / password, additional gateway without token.
 * `inProgress`: index of a configuration being connected in the Connection tab, what is still missing there is not a problem yet.
 */
export function configProblems(configs, inProgress = -1) {
    return configs.flatMap((config, index) => {
        const name = typeof config?.name === 'string' && config.name.trim() !== '' ? config.name.trim() : undefined;
        const problems = [];
        if (!name) {
            problems.push('Configuration ' + (index + 1) + ': enter a name.');
        }
        // asking for a Somfy account (the default service) would be misleading here
        const missing = isUntouched(config) ? 'not connected yet. Select it above to connect or remove it.' : missingSettings(config);
        if (missing && index !== inProgress) {
            problems.push((name ?? 'Configuration ' + (index + 1)) + ': ' + missing);
        }
        for (const key of duplicateDeviceKeys(config)) {
            problems.push((name ?? 'Configuration ' + (index + 1)) + ': "' + key + '" appears more than once under Settings for single devices – combine the entries into one.');
        }
        return problems;
    });
}
