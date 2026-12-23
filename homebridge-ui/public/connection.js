// Tab "Connection" of the settings page: guided connection for a new configuration, overview for an existing one.
// Local API: searches for gateways once Developer Mode is confirmed and checks a token as soon as it is entered.
// Somfy cloud: logs in only on a click (a rejected login may lock the account).
import {
    CLOUD_SERVICES, serviceOf, serviceLabel, gatewaysOf, isUsed, applyGateway, addAdditionalGateway, removeGateway, moveGateway, tokenOf, setToken,
    switchAccess, setAccount, missingSettings, withGatewayPins, combineDevices, describeDevices, describeGatewayError, hiddenBy, setDeviceHidden, deviceReportUrl,
    isGatewayAddress,
} from './setup.js';

const TOKEN_DELAY = 700;
const MIN_TOKEN = 10;

/** Creates an element; text is always set as text, never as HTML */
function h(tag, props = {}, ...children) {
    const element = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
        if (key.startsWith('on')) {
            element.addEventListener(key.slice(2), value);
        } else if (key in element && typeof value !== 'string') {
            element[key] = value;
        } else if (value !== undefined) {
            element.setAttribute(key, value);
        }
    }
    element.append(...children.flat().filter((child) => child !== undefined && child !== null && child !== false));
    return element;
}
const button = (label, style, onclick, disabled = false) => h('button', { type: 'button', class: 'btn ' + style, onclick, disabled }, label);
const spinner = (text) => h('span', { class: 'text-muted' },
    h('span', { class: 'spinner-border spinner-border-sm me-2', role: 'status', 'aria-hidden': 'true' }), text);
const section = (title, ...children) => h('section', {}, h('h2', { class: 'h5' }, title), ...children);

/** State of the page for one configuration (never saved) */
function newView(config, isNew) {
    const complete = !isNew && !missingSettings(config);
    return {
        overview: complete,                 // overview or guided connection
        adding: false,                      // adding a gateway to an existing local connection
        before: [],                         // its gateways before that
        chosen: !isNew,                     // local / cloud has been chosen
        savedAccess: complete ? (serviceOf(config) === 'local' ? 'local' : 'cloud') : undefined,
        developerMode: complete && serviceOf(config) === 'local',
        searching: false, searched: false, searchError: undefined, found: [],
        tokens: {},                         // gateway address -> { key, checking, result }
        open: {},                           // <details> opened or closed by the user
        address: '',                        // address being entered
        retoken: new Set(),
        login: undefined, loggingIn: false, // Somfy cloud
        remembered: {},                     // settings of the other access while switching between them
    };
}

/**
 * @param root element the page is drawn into
 * @param host { config(), update(config), changed(), request(path, body), addHome(), homes() }
 */
export function createConnectionPage(root, host) {
    let views = new WeakMap();
    let view;
    const timers = new Map();
    // drawing between pressing and releasing the mouse button would take away the element that is being clicked
    let pressed = false;
    let drawLater = false;
    root.addEventListener('pointerdown', () => {
        pressed = true;
    });
    for (const type of ['pointerup', 'pointercancel']) {
        window.addEventListener(type, () => setTimeout(() => {
            pressed = false;
            if (drawLater) {
                draw();
            }
        }));
    }

    const local = () => serviceOf(host.config()) === 'local';
    const addresses = () => gatewaysOf(host.config()).map((gateway) => gateway.address).filter((address) => address !== '');
    const pinOf = (address) => gatewaysOf(host.config()).find((gateway) => gateway.address === address)?.pin;
    // a result only counts for the settings it was tested with
    const keyOf = (address) => JSON.stringify([tokenOf(host.config(), address), pinOf(address), host.config().tlsInsecure === true]);
    const resultOf = (address) => view.tokens[address]?.key === keyOf(address) ? view.tokens[address] : undefined;
    const devices = () => combineDevices(addresses().map((address) => resultOf(address)?.result));

    async function change(config) {
        await host.update(config);
        draw();
    }

    async function search() {
        const own = view;
        own.searching = true;
        own.searchError = undefined;
        draw();
        try {
            own.found = await host.request('/discover');
        } catch (error) {
            own.found = [];
            own.searchError = error?.message ?? String(error);
        }
        own.searching = false;
        own.searched = true;
        if (own === view && local() && own.found.length === 1 && addresses().length === 0) {
            await host.update(applyGateway(host.config(), own.found[0]));
        }
        if (own === view) {
            draw();
        }
    }

    /** Tests one gateway with its token; a result for a token changed in the meantime is ignored */
    async function checkToken(address) {
        const own = view;
        const token = tokenOf(host.config(), address);
        if (token === '') {
            delete own.tokens[address];
            draw();
            return;
        }
        const state = { key: keyOf(address), checking: true };
        own.tokens[address] = state;
        draw();
        let result;
        try {
            const check = await host.request('/test', { service: 'local', user: address, password: token, gatewayPin: pinOf(address),
                tlsInsecure: host.config().tlsInsecure });
            result = check.gateways[0];
        } catch (error) {
            result = { ok: false, message: error?.message ?? String(error) };
        }
        state.checking = false;
        state.result = result;
        if (own !== view || own.tokens[address] !== state || state.key !== keyOf(address)) {
            return;
        }
        if (result.ok) {
            own.retoken.delete(address);
            // a gateway given by its IP address: keep the PIN it reported, so that only this gateway is accepted
            const pinned = withGatewayPins(host.config(), { gateways: [{ ...result, label: 'Gateway ' + address }] });
            if (pinned.added.length > 0) {
                const saved = host.update(pinned.config);
                state.key = keyOf(address);
                await saved;
            }
        }
        draw();
    }

    async function login() {
        const own = view;
        const before = JSON.stringify(host.config());
        own.loggingIn = true;
        own.login = undefined;
        draw();
        let result;
        try {
            result = (await host.request('/test', host.config())).gateways[0];
        } catch (error) {
            result = { ok: false, message: error?.message ?? String(error) };
        }
        own.loggingIn = false;
        if (own === view) {
            own.login = JSON.stringify(host.config()) === before ? result : undefined;
            draw();
        }
    }

    function choose(access) {
        if (view.chosen && (access === 'local') === local()) {
            return;
        }
        view.chosen = true;
        view.login = undefined;
        const { config, remembered } = switchAccess(host.config(), access, view.remembered);
        view.remembered = remembered;
        // a new configuration has no service yet; the region of the Somfy cloud is chosen by the user
        change({ ...config, service: config.service ?? '' });
    }

    // ---- parts of the page ----

    /** <details> that stays as the user left it when the page is drawn again */
    function details(id, open, title, ...children) {
        const element = h('details', { open: view.open[id] ?? open }, h('summary', { class: 'small',
            onclick: () => {
                view.open[id] = !element.open;
            } }, title), ...children);
        return element;
    }

    function path() {
        const icons = {
            TaHoma: 'M6 9h12a3 3 0 0 1 3 3v2a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3v-2a3 3 0 0 1 3-3zM7 13h.01M11 13h6M8 5.5a6 6 0 0 1 8 0',
            Homebridge: 'M4 11l8-7 8 7v8a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1zM8 15h8',
            'Apple Home': 'M9.5 2.5h5A2.5 2.5 0 0 1 17 5v14a2.5 2.5 0 0 1-2.5 2.5h-5A2.5 2.5 0 0 1 7 19V5a2.5 2.5 0 0 1 2.5-2.5zM11 18.5h2',
        };
        const node = (name, on, note) => {
            const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            svg.setAttribute('viewBox', '0 0 24 24');
            const line = document.createElementNS('http://www.w3.org/2000/svg', 'path');
            line.setAttribute('d', icons[name]);
            svg.append(line);
            return h('div', { class: 'node' + (on ? ' on' : '') }, svg, name, h('span', { class: 'text-muted' }, note));
        };
        const wire = (state) => h('div', { class: 'wire ' + state }, h('i'));
        const state = connectionState();
        const found = view.chosen && (local() ? addresses().length > 0 : Boolean(view.login?.ok));
        const list = devices();
        const shown = list.filter((device) => device.supported !== false && !hiddenBy(host.config(), device)).length;
        return h('div', { class: 'path', 'aria-hidden': 'true' },
            node('TaHoma', found && state !== 'failed', view.searching ? 'searching' : found ? (local() ? '' : 'Somfy cloud') : ''),
            wire(view.searching || state === 'checking' ? 'busy' : state === 'ok' ? 'on' : state === 'failed' ? 'failed' : ''),
            node('Homebridge', state === 'ok', state === 'ok' ? 'connected' : ''),
            wire(state === 'ok' ? 'on' : ''),
            node('Apple Home', state === 'ok', state === 'ok' && list.length > 0 ? shown + (shown === 1 ? ' device' : ' devices') : ''));
    }

    /** 'ok' (everything tested), 'checking', 'failed' or '' (not tested) */
    function connectionState() {
        if (!view.chosen) {
            return '';
        }
        if (!local()) {
            return view.loggingIn ? 'checking' : view.login ? (view.login.ok ? 'ok' : 'failed') : '';
        }
        const results = addresses().map(resultOf);
        if (results.some((state) => state?.checking)) {
            return 'checking';
        }
        if (results.some((state) => state?.result && !state.result.ok)) {
            return 'failed';
        }
        return results.length > 0 && results.every((state) => state?.result?.ok) ? 'ok' : '';
    }

    function accessChoice() {
        const option = (access, title, text) => h('button', { type: 'button', class: 'choice',
            'aria-pressed': String(view.chosen && (access === 'local') === local()), onclick: () => choose(access) },
        h('strong', {}, title), h('span', { class: 'text-muted small' }, text));
        const access = local() ? 'local' : 'cloud';
        return section('How should Homebridge reach your TaHoma?',
            h('div', { class: 'choices' },
                option('local', 'Directly in your home network',
                    'Local API, recommended. For TaHoma and TaHoma Switch. Fast, works without internet.'),
                option('cloud', 'Via the Somfy cloud', 'With your Somfy account. Also for Connexoon and for a second home.')),
            view.savedAccess && view.savedAccess !== access && h('div', { class: 'alert alert-warning small mt-3 mb-0', role: 'alert' },
                'Local API and Somfy cloud use different device IDs. After this change Apple Home sees all devices as new ones: '
                + 'rooms, scenes and automations have to be set up again.'));
    }

    function developerMode() {
        return section('Developer Mode',
            h('p', {}, 'The local API only answers when Developer Mode is switched on in the TaHoma app.'),
            h('label', { class: 'line' }, h('input', { type: 'checkbox', class: 'form-check-input', id: 'tahoma-devmode', checked: view.developerMode,
                onchange: (event) => {
                    view.developerMode = event.target.checked;
                    if (view.developerMode && !view.searched && !view.searching) {
                        search();
                    } else {
                        draw();
                    }
                } }), 'Developer Mode is switched on'),
            details('developer-mode', !view.developerMode, 'How to switch it on',
                h('ol', { class: 'small mt-2 mb-0' },
                    h('li', {}, 'Open the TaHoma by Somfy app and go to the parameters of your gateway.'),
                    h('li', {}, 'Tap the gateway PIN 7 times quickly and accept the terms.'),
                    h('li', {}, 'Create a token and copy it. It is shown only once.'))));
    }

    function tokenPart(address) {
        const state = resultOf(address);
        const count = state?.result?.devices?.length;
        const editing = !state?.result?.ok || view.retoken.has(address);
        const pin = pinOf(address);
        const id = 'tahoma-token-' + address;
        return h('div', { class: 'gateway' },
            h('div', {}, h('strong', {}, 'Gateway ' + (pin ?? address)), pin && h('span', { class: 'text-muted small ms-2' }, address)),
            editing
                ? [h('label', { class: 'form-label small mt-1', for: id }, 'Paste the token from the TaHoma app. It is checked right away.'),
                    h('input', { type: 'text', class: 'form-control', id, autocomplete: 'off', spellcheck: 'false',
                        value: view.retoken.has(address) ? '' : tokenOf(host.config(), address),
                        oninput: (event) => enterToken(address, event.target.value, false),
                        onchange: (event) => enterToken(address, event.target.value, true) }),
                    h('div', { class: 'small mt-2' }, state?.checking ? spinner('Checking the token …')
                        : state?.result && !state.result.ok ? [h('div', { class: 'text-danger' }, describeGatewayError(state.result.message)),
                            button('Check again', 'btn-link btn-sm p-0', () => checkToken(address))] : '')]
                : h('div', { class: 'small' }, h('span', { class: 'text-success' }, 'Token accepted, ' + count + (count === 1 ? ' device' : ' devices') + ' found'),
                    button('Use another token', 'btn-link btn-sm', () => {
                        view.retoken.add(address);
                        draw();
                        document.getElementById(id)?.focus();
                    })));
    }

    function enterToken(address, value, leaving) {
        const token = value.trim();
        clearTimeout(timers.get(address));
        if (token === '' && view.retoken.has(address)) {
            return;
        }
        if (token === tokenOf(host.config(), address) && resultOf(address)) {
            return;
        }
        view.retoken.delete(address);
        const own = view;
        const saved = host.update(setToken(host.config(), address, token));
        const check = () => saved.then(() => own === view && checkToken(address));
        if (leaving) {
            check();
        } else if (token.length >= MIN_TOKEN) {
            timers.set(address, setTimeout(check, TOKEN_DELAY));
        }
    }

    function gateways() {
        const config = host.config();
        const used = addresses();
        const moved = view.found.flatMap((gateway) => isUsed(config, gateway) ? []
            : used.filter((address) => pinOf(address) === gateway.pin).map((address) => ({ gateway, address })));
        const others = view.found.filter((gateway) => !isUsed(config, gateway) && !moved.some((entry) => entry.gateway === gateway));
        const nothing = view.searched && view.found.length === 0;
        const part = section(view.adding ? 'Gateways of this home' : 'Your gateway');
        if (view.adding) {
            part.append(h('p', {}, 'Switch on Developer Mode for the further gateway in the TaHoma app and create a token for it. All gateways of this '
                + 'home are connected through your home network. A gateway in another place, e.g. a holiday home, is a second home instead.'));
        }
        if (view.searching) {
            part.append(h('p', {}, spinner('Searching your home network …')));
        } else if (view.searchError) {
            part.append(h('p', { class: 'text-danger small' }, 'Search failed: ' + view.searchError));
        } else if (view.adding && view.searched && others.length === 0 && moved.length === 0 && used.length === view.before.length) {
            part.append(h('p', {}, 'No further gateway found. Check that Developer Mode is switched on for it, or enter its address below.'));
        } else if (nothing && !view.adding) {
            part.append(h('p', {}, 'No gateway answered. That does not have to mean that Developer Mode is off: the search does not reach gateways in '
                + 'another network or VLAN.'),
            h('ul', { class: 'small' }, h('li', {}, 'Check in the TaHoma app that Developer Mode is still on.'),
                h('li', {}, 'The first square TaHoma box and the Connectivity Kit have no local API. Use the Somfy cloud for them.')));
        } else if (view.found.length > 1 && used.length === 0) {
            part.append(h('p', {}, view.found.length + ' gateways found. Choose the ones of this home.'));
        }
        // while adding a gateway, the existing ones are only shown
        part.append(...used.map((address) => view.adding && view.before.includes(address) ? gatewayRow(address) : h('div', { class: 'used' }, tokenPart(address),
            button('Remove this gateway', 'btn-link btn-sm text-danger p-0', () => change(removeGateway(host.config(), address))))));
        if (!view.searching) {
            part.append(...moved.map(({ gateway, address }) => h('div', { class: 'line flex-wrap' },
                'Gateway ' + gateway.pin + ' now has the address ' + gateway.ip + '.',
                button('Use the new address', 'btn-outline-primary btn-sm', () => change(moveGateway(host.config(), address, gateway.ip)).then(testAll)))));
        }
        if (!view.searching && others.length > 0) {
            part.append(...others.map((gateway) => h('div', { class: 'line' }, 'Gateway ' + gateway.pin,
                h('span', { class: 'text-muted small' }, gateway.ip),
                h('span', { class: 'ms-auto' }, button(used.length === 0 ? 'Use this gateway' : 'Add this gateway', 'btn-outline-primary btn-sm',
                    () => change(addresses().length === 0 ? applyGateway(host.config(), gateway) : addAdditionalGateway(host.config(), gateway)))))));
        }
        if (!view.searching) {
            const add = (event) => {
                event?.preventDefault();
                const input = document.getElementById('tahoma-address');
                const address = input.value.trim();
                if (!isGatewayAddress(address) || addresses().includes(address)) {
                    input.classList.add('is-invalid');
                    return;
                }
                view.address = '';
                const gateway = { ip: address };
                change(addresses().length === 0 ? applyGateway(host.config(), gateway) : addAdditionalGateway(host.config(), gateway));
            };
            part.append(details('address', (used.length === 0 && nothing) || Boolean(view.searchError) || (view.adding && view.searched && others.length === 0
                && used.length === view.before.length),
                used.length === 0 || view.adding ? 'Enter the address yourself' : 'Another gateway of this home (TaHoma 2.8: up to three)',
                h('div', { class: 'd-flex flex-wrap gap-2 mt-2' },
                    h('input', { type: 'text', class: 'form-control w-auto', id: 'tahoma-address', placeholder: '192.168.1.10', value: view.address,
                        oninput: (event) => {
                            view.address = event.target.value;
                        },
                        'aria-label': 'IP address or PIN of the gateway', autocomplete: 'off', onkeydown: (event) => event.key === 'Enter' && add(event) }),
                    button('Use this address', 'btn-outline-primary', add),
                    button('Search again', 'btn-outline-primary', search)),
                h('p', { class: 'small text-muted mt-2 mb-0' },
                    'IP address or PIN of the gateway. With an IP address: reserve it in your router, so that it does not change.')));
        }
        return part;
    }

    function account() {
        const config = host.config();
        const service = serviceOf(config);
        const services = CLOUD_SERVICES.includes(service) ? CLOUD_SERVICES : [service, ...CLOUD_SERVICES];
        const enter = (values) => {
            const tested = Boolean(view.login);
            view.login = undefined;
            const saved = host.update(setAccount(host.config(), values));
            if (tested) {
                draw();
            }
            return saved;
        };
        const field = (id, label, input) => h('div', {}, h('label', { class: 'form-label', for: id }, label), input);
        return section('Somfy account',
            h('div', { class: 'choices mb-3' },
                field('tahoma-region', 'Region', h('select', { id: 'tahoma-region', class: 'form-select',
                    onchange: (event) => enter({ service: event.target.value }).then(draw) },
                services.map((value) => h('option', { value, selected: value === service, disabled: value === '' }, value === '' ? 'Choose your region' : serviceLabel({ service: value }))))),
                field('tahoma-mail', 'E-mail address', h('input', { id: 'tahoma-mail', type: 'text', inputmode: 'email', class: 'form-control', autocomplete: 'off',
                    value: config.user ?? '', oninput: (event) => enter({ user: event.target.value.trim() }) })),
                field('tahoma-password', 'Password', h('input', { id: 'tahoma-password', type: 'password', class: 'form-control',
                    autocomplete: 'new-password', value: config.password ?? '', oninput: (event) => enter({ password: event.target.value }) }))),
            loginPart());
    }

    function loginPart() {
        return h('div', {}, h('div', { class: 'd-flex flex-wrap gap-2 align-items-center' },
            button('Test login', 'btn-primary', login, view.loggingIn || host.config().service === ''),
            view.loggingIn ? spinner('Logging in …') : view.login
                ? h('span', { class: view.login.ok ? 'text-success' : 'text-danger' }, view.login.ok ? 'Login works' : view.login.message)
                : h('span', { class: 'small text-muted' }, 'Only when you click, so that your account is not locked.')),
        h('p', { class: 'small text-muted mt-3 mb-0' },
            'Your devices appear in Apple Home after saving and restarting. They are not listed here, because Somfy limits how often the list can be read.'));
    }

    function deviceList() {
        const list = devices();
        if (list.length === 0) {
            return undefined;
        }
        const config = host.config();
        return section('Devices for Apple Home',
            h('p', { class: 'mb-1' }, describeDevices(list, config)),
            h('p', { class: 'small text-muted' }, view.savedAccess
                ? 'Unticking a device removes it from Apple Home together with its room, scenes and automations. Ticking it again adds it as a new device.'
                : 'Untick what should not appear in Apple Home.'),
            list.map((device) => {
                const hidden = hiddenBy(config, device);
                const byType = Boolean(hidden && !hidden.byName);
                const id = 'tahoma-device-' + device.id;
                return h('div', { class: 'line device' },
                    // hidden by a type or protocol (affects several devices): changed in the settings instead
                    h('input', { type: 'checkbox', class: 'form-check-input', id, checked: !hidden, disabled: byType,
                        onchange: (event) => change(setDeviceHidden(host.config(), device, !event.target.checked)) }),
                    h('label', { for: id }, device.name,
                        device.label !== device.name && h('span', { class: 'sub text-muted' }, 'TaHoma app: ' + device.label),
                        byType && h('span', { class: 'sub text-muted' }, 'hidden by "' + hidden.entry + '" in the settings')),
                    h('span', { class: 'kind small text-muted' }, device.uiClass + ', ' + device.protocol, h('span', { class: 'sub' }, device.widget),
                        device.supported === false && h('span', { class: 'sub' }, 'Not supported yet, no function in Apple Home – ',
                            h('a', { href: deviceReportUrl(device), target: '_blank', rel: 'noopener noreferrer' }, 'report this device'))));
            }));
    }

    /** A gateway with the result of its test */
    function gatewayRow(address) {
        const state = resultOf(address);
        const pin = pinOf(address);
        return h('div', { class: 'line flex-wrap' }, 'Gateway ' + (pin ?? address), pin && h('span', { class: 'text-muted small' }, address),
            h('span', { class: 'ms-auto small' }, state?.checking ? spinner('Checking …')
                : state?.result ? h('span', { class: state.result.ok ? 'text-success' : 'text-danger' },
                    state.result.ok ? 'Connected' : describeGatewayError(state.result.message)) : ''));
    }

    function overview() {
        const rows = local() ? addresses().map(gatewayRow) : [h('div', { class: 'line' }, serviceLabel(host.config()), h('span', { class: 'text-muted small' }, host.config().user ?? '')), loginPart()];
        const edit = (adding) => {
            view.overview = false;
            view.adding = adding;
            view.before = addresses();
            if (adding) {
                search();
            } else {
                draw();
            }
        };
        return [section('Connection', ...rows, h('div', { class: 'd-flex flex-wrap gap-2 mt-3' },
            local() && button('Test again', 'btn-outline-primary', testAll, connectionState() === 'checking'),
            local() && button('Add another gateway', 'btn-outline-primary', () => edit(true)),
            button('Change connection', 'btn-outline-primary', () => edit(false)))),
        deviceList()];
    }

    function testAll() {
        addresses().forEach((address) => checkToken(address));
    }

    function secondHome() {
        return section('A second home?',
            h('p', {}, 'For example a holiday home with its own Somfy account. It gets its own connection and its own bridge. '
                + 'Another gateway of this home belongs to the connection above instead.'),
            button('Add a second home', 'btn-outline-primary', host.addHome));
    }

    function title() {
        const state = connectionState();
        const name = host.homes() > 1 ? ': ' + (host.config().name ?? '') : '';
        if (view.adding) {
            return 'Add another gateway' + name;
        }
        if (!view.overview) {
            return 'Connect your TaHoma' + name;
        }
        return { ok: 'Your TaHoma is connected', checking: 'Checking the connection …', failed: 'No connection to your TaHoma' }[state] ?? 'Your TaHoma is set up';
    }

    function draw() {
        if (pressed) {
            drawLater = true;
            return;
        }
        drawLater = false;
        // drawing replaces the fields: keep the cursor where it is
        const active = root.contains(document.activeElement) ? document.activeElement : undefined;
        const selection = ['text', 'password'].includes(active?.type) ? [active.selectionStart, active.selectionEnd] : undefined;
        const content = view.overview ? overview() : view.adding ? [gateways(), deviceList()] : [
            accessChoice(),
            view.chosen && local() && developerMode(),
            view.chosen && local() && view.developerMode && gateways(),
            view.chosen && !local() && account(),
            view.chosen && local() && view.developerMode && deviceList(),
        ];
        const ready = view.chosen && connectionState() === 'ok' && !missingSettings(host.config());
        root.replaceChildren(h('h1', { class: 'h4' }, title()), path(), ...content.filter(Boolean),
            ready && host.unsaved() ? h('div', { class: 'alert alert-success mt-3 mb-0', role: 'status' },
                'Ready. Click Save below and restart Homebridge when asked.') : '',
            view.overview && host.homes() === 1 ? secondHome() : '',
            !view.overview && view.savedAccess && !missingSettings(host.config())
                ? h('section', {}, button('Back to the overview', 'btn-outline-primary', () => {
                    view.overview = true;
                    view.adding = false;
                    draw();
                })) : '');
        if (active?.id) {
            const field = document.getElementById(active.id);
            field?.focus();
            if (selection && ['text', 'password'].includes(field?.type)) {
                field.setSelectionRange(...selection);
            }
        }
    }

    return {
        draw,
        /** Shows a configuration; `key` identifies it while the page is open, `isNew` starts with the choice of the access */
        show(key, isNew) {
            timers.forEach(clearTimeout);
            timers.clear();
            view = views.get(key);
            const first = !view;
            if (first) {
                view = newView(host.config(), isNew);
                views.set(key, view);
            }
            if (!view.chosen && (host.config().user || host.config().password)) {
                // entered in the settings form in the meantime
                view.chosen = true;
            }
            draw();
            if (local() && view.overview && addresses().some((address) => !resultOf(address))) {
                testAll();
            }
        },
        reset() {
            views = new WeakMap();
        },
    };
}
