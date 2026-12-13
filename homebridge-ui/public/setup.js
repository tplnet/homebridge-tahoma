// Helpers of the settings page (no DOM access, tested in test/settings-page.mjs)

export const PLATFORM = 'Tahoma';
export const DEFAULT_NAME = 'TaHoma';

const SERVICE_LABELS = {
    local: 'Local API',
    somfy_europe: 'Somfy cloud (Europe)',
    somfy_australia: 'Somfy cloud (Australia)',
    somfy_north_america: 'Somfy cloud (North America)',
};

export function serviceOf(config) {
    return String(config?.service ?? 'somfy_europe').toLowerCase();
}

export function serviceLabel(config) {
    return SERVICE_LABELS[serviceOf(config)] ?? serviceOf(config);
}

/** Name of a configuration in the selection (only shown with several configurations from the JSON editor) */
export function configLabel(config, index) {
    const name = typeof config?.name === 'string' && config.name.trim() !== '' ? config.name.trim() : 'Configuration ' + (index + 1);
    return name + ' – ' + serviceLabel(config);
}

const additionalOf = (config) => (Array.isArray(config?.additionalGateways) ? config.additionalGateways : [])
    .filter((entry) => typeof entry?.gateway === 'string' && entry.gateway.trim() !== '');

/** The gateways of a configuration: the first one and, with the local API, the additional ones */
export function gatewaysOf(config) {
    const first = config?.user ?? config?.gateway ?? '';
    if (serviceOf(config) !== 'local') {
        return [{ role: 'cloud', address: first, label: 'Somfy cloud' }];
    }
    return [
        { role: 'first', address: first, label: 'Gateway ' + first },
        ...additionalOf(config).map((entry) => ({ role: 'additional', address: entry.gateway.trim(), label: 'Gateway ' + entry.gateway.trim() })),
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
    if (use === 'pin' || !gateway.pin) {
        delete result.gatewayPin;
    } else {
        result.gatewayPin = gateway.pin;
    }
    return result;
}

/** Adds a found gateway as an additional gateway (local API); the token has to be entered in the form */
export function addAdditionalGateway(config, gateway, use = 'ip') {
    if (isUsed(config, gateway)) {
        return config;
    }
    const entries = Array.isArray(config?.additionalGateways) ? config.additionalGateways.filter((entry) => entry?.gateway || entry?.token) : [];
    const entry = use === 'pin' || !gateway.pin ? { gateway: use === 'pin' ? gateway.pin : gateway.ip, token: '' }
        : { gateway: gateway.ip, token: '', pin: gateway.pin };
    return { ...config, service: 'local', additionalGateways: [...entries, entry] };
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

/** What is missing before a connection test makes sense, or undefined */
export function missingSettings(config) {
    const user = config?.user ?? config?.gateway;
    const password = config?.password ?? config?.token;
    if (serviceOf(config) === 'local') {
        if (!user) {
            return 'Enter the gateway PIN or IP address (or search for gateways below).';
        }
        if (!password) {
            return 'Enter the token from the TaHoma app (Developer Mode).';
        }
        const withoutToken = additionalOf(config).find((entry) => !String(entry.token ?? '').trim());
        if (withoutToken) {
            return 'Enter the token of the additional gateway ' + withoutToken.gateway.trim() + ' in the settings.';
        }
    } else if (!user || !password) {
        return 'Enter the e-mail address and password of your Somfy account.';
    }
    return undefined;
}

/** Text of the test result of one gateway */
export function describeResult(result) {
    if (!result?.ok) {
        return { kind: 'danger', text: result?.message ?? 'Unknown error' };
    }
    const devices = result.devices ? ' – ' + result.devices.length + ' devices' : '';
    return { kind: 'success', text: result.message + devices };
}

/** Summary of a test of all gateways; the devices hidden in the configuration are not counted */
export function describeInstallation(check, config) {
    const failed = (check?.gateways ?? []).filter((gateway) => !gateway.ok).length;
    if (failed > 0) {
        return { kind: 'danger', title: failed === 1 ? 'One gateway failed' : failed + ' gateways failed' };
    }
    if (!check?.devices) {
        return { kind: 'success', title: 'Connection works' };
    }
    const shown = check.devices.filter((device) => !hiddenBy(config, device)).length;
    const hidden = check.devices.length - shown;
    return { kind: 'success', title: 'Connection works – ' + shown + ' devices will appear in Apple Home' + (hidden ? ', ' + hidden + ' hidden' : '') };
}

const QUOTES = /^["'\u201C\u201D\u201E\u2018\u2019\u201A]+|["'\u201C\u201D\u201E\u2018\u2019\u201A]+$/g;
const cleanName = (value) => String(value).trim().replace(QUOTES, '').trim();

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
 * (can be undone by ticking the device again) or a type / protocol that hides several devices.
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
        return hiddenBy(config, device) ? config : { ...config, exclude: [...list, device.label] };
    }
    const own = new Set([device.label, device.name].filter(Boolean));
    const kept = list.flatMap((entry) => {
        if (!entry.includes(',')) {
            return own.has(cleanName(entry)) ? [] : [entry];
        }
        // an entry with several names: keep the other names
        const rest = entry.split(',').map(cleanName).filter((name) => name !== '' && !own.has(name));
        return rest.length > 0 ? rest : [];
    });
    return { ...config, exclude: kept };
}

/**
 * The configurations to hand to the Homebridge UI. The UI does not replace a configuration but copies the new one over
 * the old one (Object.assign), so a key that was removed (e.g. the last entry of a list taken away in the form, or a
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

/** Adds a configuration at the end (e.g. a second home with its own Somfy account) */
export function addConfiguration(configs) {
    return [...configs, { platform: PLATFORM, name: newConfigName(configs), service: 'somfy_europe' }];
}

/** Removes a configuration; the last one is kept */
export function removeAt(configs, index) {
    return configs.length > 1 ? configs.filter((_, i) => i !== index) : configs;
}

/**
 * Applies the content of the settings form to a configuration: the form fields come from the form (a field cleared in
 * the form is removed), fields outside the schema (platform, _bridge with the child bridge) are kept.
 */
export function mergeFormChange(config, change, properties) {
    const result = {};
    for (const [key, value] of Object.entries(config ?? {})) {
        if (!(key in (properties ?? {}))) {
            result[key] = value;
        }
    }
    const merged = { ...result, ...change, platform: config?.platform ?? PLATFORM };
    if (Array.isArray(merged.devicesConfig)) {
        // the form adds an empty entry to a list it shows: only entries with a device name are kept
        const entries = merged.devicesConfig.filter((entry) => typeof entry?.key === 'string' && entry.key.trim() !== '');
        if (entries.length > 0) {
            merged.devicesConfig = entries;
        } else {
            delete merged.devicesConfig;
        }
    }
    return merged;
}

/** Device names or types that appear in more than one entry of *Device specific config* (only one of them would apply) */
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
 * Problems that prevent saving, one text per configuration (the form drawn by this page is not checked by the
 * Homebridge UI itself): missing name, gateway / account or token / password, additional gateway without token.
 */
export function configProblems(configs) {
    return configs.flatMap((config, index) => {
        const name = typeof config?.name === 'string' && config.name.trim() !== '' ? config.name.trim() : undefined;
        const problems = [];
        if (!name) {
            problems.push('Configuration ' + (index + 1) + ': enter a name.');
        }
        const missing = missingSettings(config);
        if (missing) {
            problems.push((name ?? 'Configuration ' + (index + 1)) + ': ' + missing.replace(' (or search for gateways below)', ''));
        }
        for (const key of duplicateDeviceKeys(config)) {
            problems.push((name ?? 'Configuration ' + (index + 1)) + ': "' + key + '" appears more than once under Device specific config – combine the entries into one.');
        }
        return problems;
    });
}
