// Tab "Settings" of the settings page: everything except the connection itself (see connection.js).
// Changes go to the configuration at once, saved with the Save button of the Homebridge UI. Settings this page does not
// know (JSON config) stay as they are.
import { serviceOf, serviceLabel, gatewaysOf, hiddenBy } from './setup.js';
import {
    kindChoices, deviceEntries, withDeviceEntries, setDeviceOption, inheritedOptions, devicesOfEntry, kindOfEntry, optionsFor, summarizeEntry, entryChoices,
    debugOfEntry, parseLowSpeed, parseZones, toggleZone, numberProblem, addName,
} from './options.js';
import { h, button, section, tile, pill, debugNote, toggle, createDraw } from './dom.js';

const OPTIONS = {
    reverse: { type: 'switch', label: 'Reverse direction', hint: 'Swap open and close, e.g. after a wrong installation.' },
    lowSpeed: { type: 'lowSpeed', label: 'Low speed', hint: 'For roller shutters with a quiet mode ("discreet" in the TaHoma app). Others move at normal speed.' },
    blindMode: { type: 'switch', label: 'Slider controls the slats',
        hint: 'Blind mode: 100 % opens the blind, 0 % closes it, everything in between closes it with tilted slats.' },
    blindsOnRollerShutter: { type: 'switch', label: 'Driven by a roller shutter motor',
        hint: 'At positions in between, the blind moves back a little so that the slats stay open.' },
    defaultPosition: { type: 'number', unit: '%', placeholder: '0', label: 'Position after a command', hint: 'Shown in Apple Home when the device has moved, e.g. 50.' },
    movementDuration: { type: 'number', unit: 's', placeholder: 'off', label: 'Movement duration',
        hint: 'Time from fully open to closed. Makes positions in between possible: the plugin stops the device in time.' },
    offsetMovementDuration: { type: 'number', unit: 's', placeholder: '0', label: 'Start delay', hint: 'Extra time until the device really starts to move.' },
    cyclic: { type: 'switch', label: 'Closes by itself', hint: 'Apple Home shows the door as closed again after the time below.' },
    cycleDuration: { type: 'number', unit: 's', placeholder: '5', label: 'Time until closed' },
    pedestrianDuration: { type: 'number', unit: 's', placeholder: 'off', label: 'Pedestrian opening',
        hint: 'For gates without a pedestrian button: open for this time, then stop. Appears as an extra lock in Apple Home.' },
    stayZones: { type: 'zones', fallback: 'A', label: 'Zones for "Home"', hint: 'Armed when you choose Home in Apple Home.' },
    nightZones: { type: 'zones', fallback: 'B', label: 'Zones for "Night"', hint: 'Armed when you choose Night in Apple Home.' },
    derogationDuration: { type: 'number', unit: 'h', placeholder: '1', label: 'Temporary changes last', hint: 'Atlantic and Thermor heating zones.' },
    comfort: { type: 'number', unit: '°C', placeholder: '19', label: 'Comfort temperature', hint: 'Electrical heaters with pilot wire: temperature that stands for the comfort mode.' },
    eco: { type: 'number', unit: '°C', placeholder: '17', label: 'Eco temperature', hint: 'Electrical heaters with pilot wire: temperature that stands for the eco mode.' },
    debug: { type: 'switch', label: 'Debug log for this device', hint: 'Logs its commands and states, for troubleshooting.' },
};

const count = (number, one, many) => number + ' ' + (number === 1 ? one : many);

/**
 * @param root element the page is drawn into
 * @param host { config(), update(config), devices(), homes(), properties, check(), openConnection() }; `properties` of the settings schema (limits
 *     of numbers), `check` is called when problems() may have changed
 */
export function createSettingsPage(root, host) {
    const fresh = () => ({
        noFeedback: undefined,  // settings for devices without feedback folded or not
        open: -1,               // entry shown with its settings
        kinds: {},              // kind chosen by the user for an entry without a known device
        adding: false,          // 'choose' or 'name' while an entry is added
        advanced: false,
        added: new Set(),       // entries added on this page, forgotten again if nothing is set
        scenarios: undefined,   // list of scenario names while "all" or "none" is selected
        drafts: {},             // names being entered
    });
    let state = fresh();
    const invalid = new Map();  // field -> problem, the last valid value stays in the configuration
    const draw = createDraw(root, paint);
    const local = () => serviceOf(host.config()) === 'local';

    const set = (key, value) => {
        const config = { ...host.config() };
        if (value === undefined || value === '') {
            delete config[key];
        } else {
            config[key] = value;
        }
        return host.update(config);
    };

    // ---- fields ----

    /** One setting: label and explanation on the left, the control on the right */
    const row = (id, label, hint, ...control) => h('div', { class: 'setting' + (control[0]?.matches?.('.switch, .btn') ? ' narrow' : '') },
        h('div', {}, h('label', { for: id }, label), hint && h('span', { class: 'sub text-muted', id: id + '-hint' }, hint)),
        h('div', { class: 'control' }, ...control));

    const switchRow = (id, label, hint, value, onchange) => row(id, label, hint,
        toggle({ id, checked: value === true, 'aria-describedby': hint ? id + '-hint' : undefined, onchange: (event) => onchange(event.target.checked) }));

    function numberRow(id, label, hint, { value, unit, placeholder, limits, onvalue }) {
        const message = h('div', { class: 'text-danger small', role: 'alert' });
        const input = h('input', { type: 'number', class: 'form-control', id, placeholder, step: limits.type === 'integer' ? '1' : 'any', min: limits.minimum?.toString(),
            max: limits.maximum?.toString(), value: String(value ?? ''), 'aria-describedby': hint ? id + '-hint' : undefined,
            oninput: () => {
                const problem = input.validity.badInput ? 'Enter a number.' : numberProblem(input.value, { ...limits, integer: limits.type === 'integer' });
                input.classList.toggle('is-invalid', Boolean(problem));
                message.textContent = problem ?? '';
                if (problem) {
                    invalid.set(id, label + ': ' + problem);
                    host.check();
                } else {
                    invalid.delete(id);
                    onvalue(input.value === '' ? undefined : Number(input.value));
                }
            } });
        return row(id, label, hint, h('div', { class: 'input-group' }, input, h('span', { class: 'input-group-text' }, unit)), message);
    }

    /** Names that can be removed one by one, and a field to add another one */
    function names({ id, list, note, remove, add, suggestions, placeholder, label, action }) {
        const input = h('input', { type: 'text', class: 'form-control', id, placeholder, list: id + '-list', autocomplete: 'off', 'aria-label': label,
            value: state.drafts[id] ?? '',
            oninput: (event) => {
                state.drafts[id] = event.target.value;
            },
            onkeydown: (event) => {
                if (event.key === 'Enter') {
                    event.preventDefault();
                    submit();
                }
            } });
        const submit = () => {
            if (input.value.trim() !== '') {
                state.drafts[id] = '';
                add(input.value);
            }
        };
        return [
            list.length > 0 && h('ul', { class: 'chips' }, list.map((name, index) => h('li', {}, h('span', {}, name,
                note?.(name) && h('span', { class: 'text-muted small ms-2' }, note(name))),
            h('button', { type: 'button', 'aria-label': 'Remove ' + name, title: 'Remove', onclick: () => remove(index) }, '×')))),
            h('div', { class: 'add' }, input, h('datalist', { id: id + '-list' }, suggestions.map((value) => h('option', { value }))),
                button(action, 'btn-outline-primary', submit)),
        ];
    }

    // ---- settings of single devices ----

    const limitsOf = (option) => host.properties.devicesConfig?.items?.properties?.[option] ?? {};

    function optionRow(entry, index, name) {
        const inherited = inheritedOptions(host.config(), entry, host.devices())[name];
        const value = entry[name] ?? inherited?.value;      // what applies to the device
        const option = { ...OPTIONS[name] };
        if (inherited && entry[name] === undefined) {
            option.hint = [option.hint, 'Set for all ' + inherited.from + ' devices.'].filter(Boolean).join(' ');
        }
        const id = 'tahoma-device-' + name;
        const change = (next, redraw = false) => {
            host.update(setDeviceOption(host.config(), index, name, next));
            if (redraw) {
                draw();
            }
        };
        switch (option.type) {
            case 'switch':
                return switchRow(id, option.label, option.hint, value, (on) => change(on, name === 'debug'));
            case 'number':
                return numberRow(id, option.label, option.hint, { value: entry[name], unit: option.unit, placeholder: String(inherited?.value ?? option.placeholder), limits: limitsOf(name),
                    onvalue: change });
            case 'zones': {
                const zones = parseZones(value ?? option.fallback);
                return h('div', { class: 'setting', role: 'group', 'aria-label': option.label },
                    h('div', {}, option.label, h('span', { class: 'sub text-muted' }, option.hint)),
                    h('div', { class: 'zones' }, ['A', 'B', 'C'].map((zone) => h('label', {}, h('input', { type: 'checkbox', id: id + zone, checked: zones.includes(zone),
                        onchange: (event) => change(toggleZone(value ?? option.fallback, zone, event.target.checked), true) }), h('span', {}, zone)))));
            }
            default: {
                const speed = parseLowSpeed(value);
                const time = (which, label) => h('input', { type: 'time', class: 'form-control', id: id + which, 'aria-label': label, value: speed[which], required: true,
                    onchange: (event) => {
                        // an incomplete time is not saved, the last one stays
                        const next = { ...speed, [which]: event.target.value || speed[which] };
                        change(next.from + '-' + next.to, true);
                    } });
                return row(id, option.label, option.hint, h('select', { class: 'form-select', id, onchange: (event) => change(
                    { off: false, always: true, times: speed.from + '-' + speed.to }[event.target.value], true) },
                [['off', 'Off'], ['always', 'Always'], ['times', 'At certain times']].map(([value, label]) => h('option', { value, selected: value === speed.mode }, label))),
                speed.mode === 'times' && h('div', { class: 'times' }, time('from', 'Low speed from'), '–', time('to', 'Low speed until')));
            }
        }
    }

    /** Settings for devices that do not report their state: folded away if the device (probably) does */
    function withoutFeedback({ noFeedback, noFeedbackApplies }, entry, rows) {
        if (noFeedbackApplies) {
            return rows(noFeedback);
        }
        const element = h('details', { class: 'note', open: state.noFeedback ?? (noFeedbackApplies === undefined || noFeedback.some((name) => entry[name] !== undefined)) },
            h('summary', { class: 'text-muted small', onclick: () => {
                state.noFeedback = !element.open;
            } }, 'Only for devices that do not report their state (RTS)'), rows(noFeedback));
        return element;
    }

    function entryBody(entry, index) {
        const devices = host.devices();
        const kind = state.kinds[index] ?? kindOfEntry(entry, devices);
        const known = devicesOfEntry(entry, devices).devices.length > 0;
        const chosen = kindOfEntry(entry, devices) === undefined;
        const options = optionsFor(entry, kind, devices);
        const rows = (list) => list.map((name) => optionRow(entry, index, name));
        const noFeedback = options.noFeedback.length > 0 && kind !== undefined;
        return h('div', { class: 'body' },
            !known && row('tahoma-device-key', 'Device name or type', 'As in the TaHoma app or in the Homebridge log ("Configure device …"), or a type such as RollerShutter.',
                h('input', { type: 'text', class: 'form-control', id: 'tahoma-device-key', value: entry.key, autocomplete: 'off',
                    onchange: (event) => {
                        const key = event.target.value.trim();
                        if (key !== '') {
                            host.update(setDeviceOption(host.config(), index, 'key', key));
                        }
                        draw();
                    } })),
            chosen && row('tahoma-device-kind', 'Kind of device', 'Only decides which settings are shown here.',
                h('select', { class: 'form-select', id: 'tahoma-device-kind', onchange: (event) => {
                    state.kinds[index] = event.target.value;
                    draw();
                } }, kind === undefined && h('option', { value: '', selected: true, disabled: true }, 'Choose'),
                kindChoices().map(({ id, label }) => h('option', { value: id, selected: id === kind }, label)))),
            rows(options.main),
            noFeedback && withoutFeedback(options, entry, rows),
            rows(options.extra),
            rows(options.all),
            options.unknown.length > 0 && h('p', { class: 'small text-muted' }, 'Also set in the JSON config: ' + options.unknown.join(', ')),
            button('Remove these settings', 'btn-link btn-sm text-danger p-0 mt-2', () => {
                const entries = deviceEntries(host.config());
                state.open = -1;
                state.kinds = {};
                host.update(withDeviceEntries(host.config(), entries.filter((_, i) => i !== index)));
                draw();
            }));
    }

    function entryRow(entry, index) {
        const { devices, byType } = devicesOfEntry(entry, host.devices());
        const open = state.open === index;
        const about = byType ? 'All ' + count(devices.length, 'device', 'devices') + ' of this type'
            : devices.length > 0 ? devices[0].uiClass + ' · ' + devices[0].protocol : undefined;
        const iconOf = { cover: 'RollerShutter', blind: 'VenetianBlind', door: 'GarageDoor', gate: 'Gate', alarm: 'Alarm', heating: 'HeatingSystem' };
        return h('li', { class: 'card-row column' + (open ? ' open' : '') },
            h('button', { type: 'button', class: 'head', id: 'tahoma-entry-' + index, 'aria-expanded': String(open), onclick: () => {
                state.open = open ? -1 : index;
                state.noFeedback = undefined;
                draw();
            } }, tile(devices[0]?.uiClass ?? iconOf[state.kinds[index] ?? kindOfEntry(entry, [])] ?? ''),
            h('span', { class: 'info' }, h('h3', {}, entry.key), h('span', { class: 'sub' }, [about, open ? undefined : summarizeEntry(entry)].filter(Boolean).join(' · ')),
                debugOfEntry(host.config(), entry, host.devices()) && debugNote()),
            byType && pill('Type', 'own'), h('span', { class: 'chevron', 'aria-hidden': 'true' })),
            open && entryBody(entry, index));
    }

    async function addEntry(key) {
        const entries = deviceEntries(host.config());
        const existing = entries.findIndex((entry) => entry.key.trim() === key.trim());
        state.adding = false;
        state.noFeedback = undefined;
        state.drafts.key = '';
        state.open = existing >= 0 ? existing : entries.length;
        if (existing < 0) {
            state.added.add(key.trim());
            await host.update(withDeviceEntries(host.config(), [...entries, { key: key.trim() }]));
        }
        draw();
        document.getElementById('tahoma-entry-' + state.open)?.scrollIntoView({ block: 'nearest' });
    }

    function adding() {
        const choices = entryChoices(host.config(), host.devices());
        const none = choices.devices.length === 0 && choices.types.length === 0;
        const cancel = button('Cancel', 'btn-link', () => {
            state.adding = false;
            draw();
        });
        if (state.adding === 'choose' && !none) {
            return h('div', { class: 'add mt-3' }, h('select', { class: 'form-select', id: 'tahoma-add-device', 'aria-label': 'Device', onchange: (event) => {
                const [kind, ...name] = event.target.value.split(':');
                if (kind === 'name') {
                    state.adding = 'name';
                    draw();
                    document.getElementById('tahoma-add-name')?.focus();
                } else {
                    addEntry(name.join(':'));
                }
            } }, h('option', { value: '', selected: true, disabled: true }, 'Choose a device'),
            choices.devices.length > 0 && h('optgroup', { label: 'One device' }, choices.devices.map((name) => h('option', { value: 'key:' + name }, name))),
            choices.types.length > 0 && h('optgroup', { label: 'All devices of a type' },
                choices.types.map(({ type, count: number }) => h('option', { value: 'key:' + type }, type + ' (' + number + ')'))),
            h('option', { value: 'name:' }, 'Enter a name …')), cancel);
        }
        const submit = () => state.drafts.key?.trim() && addEntry(state.drafts.key);
        return h('div', { class: 'mt-3' }, h('label', { class: 'form-label', for: 'tahoma-add-name' }, 'Device name or type'),
            h('div', { class: 'add' }, h('input', { type: 'text', class: 'form-control', id: 'tahoma-add-name', autocomplete: 'off', value: state.drafts.key ?? '',
                oninput: (event) => {
                    state.drafts.key = event.target.value;
                },
                onkeydown: (event) => event.key === 'Enter' && submit() }), button('Add', 'btn-outline-primary', submit), cancel),
            h('p', { class: 'small text-muted mt-1 mb-0' }, 'As in the TaHoma app or in the Homebridge log ("Configure device …"), or a type such as RollerShutter.'));
    }

    function deviceSettings() {
        const entries = deviceEntries(host.config());
        return section('Settings for single devices',
            h('p', { class: 'text-muted' }, 'Most devices need none. For example for a shutter that moves the wrong way round, or an RTS device without feedback.'),
            entries.length > 0 && h('ul', { class: 'cards' }, entries.map(entryRow)),
            state.adding ? adding() : h('div', { class: 'mt-3' }, button('Add a device', 'btn-outline-primary', () => {
                state.adding = 'choose';
                draw();
                document.getElementById('tahoma-add-device')?.focus();
                document.getElementById('tahoma-add-name')?.focus();
            })));
    }

    // ---- other sections ----

    function general() {
        const config = host.config();
        const gateways = gatewaysOf(config).filter((gateway) => gateway.address !== '');
        const access = serviceLabel(config) + (gateways.length === 0 ? '' : ', '
            + (gateways.length > 1 ? count(gateways.length, 'gateway', 'gateways') : gateways[0].pin ? 'gateway ' + gateways[0].pin : gateways[0].address));
        return section('General', h('div', { class: 'group-card' },
            // with several homes the name is above the tabs
            host.homes() === 1 && row('tahoma-name', 'Name', 'Shown in the Homebridge log.', h('input', { type: 'text', class: 'form-control', id: 'tahoma-name', maxlength: '60',
                autocomplete: 'off', value: config.name ?? '', oninput: (event) => host.update({ ...host.config(), name: event.target.value }) })),
            h('div', { class: 'setting narrow' }, h('div', {}, 'Connection', h('span', { class: 'sub text-muted' }, access)),
                h('div', { class: 'control' }, button('Change', 'btn-outline-primary', host.openConnection)))));
    }

    function hidden() {
        const config = host.config();
        const devices = host.devices();
        const list = (Array.isArray(config.exclude) ? config.exclude : []).filter((entry) => typeof entry === 'string' && entry.trim() !== '');
        const change = (next) => {
            set('exclude', next.length > 0 ? next : undefined);
            draw();
        };
        const open = devices.filter((device) => !hiddenBy(config, device));
        return section('Hidden from Apple Home',
            h('p', { class: 'text-muted' }, 'Devices' + (local() ? '' : ' and scenarios') + ' that should not appear, by name, type (Light) or radio protocol (io, rts). '
                + 'A hidden device loses its room, scenes and automations.' + (local() ? ' Single devices can also be switched off in the Connection tab.' : '')),
            names({ id: 'tahoma-hide', list, placeholder: 'Name or type', label: 'Name or type to hide', action: 'Hide',
                // how many devices a type hides; a name speaks for itself
                note: (entry) => {
                    const matches = devices.map((device) => hiddenBy({ exclude: [entry] }, device)).filter(Boolean);
                    return matches.some((match) => !match.byName) ? count(matches.length, 'device', 'devices') : undefined;
                },
                suggestions: [...new Set([...open.map((device) => device.label), ...open.map((device) => device.uiClass), ...open.map((device) => device.protocol)])]
                    .filter(Boolean),
                remove: (index) => change(list.filter((_, i) => i !== index)),
                add: (name) => change(addName(list, name)) }));
    }

    function scenarios() {
        if (local()) {
            return undefined;
        }
        const value = host.config().exposeScenarios;
        const mode = Array.isArray(value) ? 'some' : value === true ? 'all' : 'none';
        const change = (next) => {
            set('exposeScenarios', next);
            draw();
        };
        return section('Scenarios',
            h('div', { class: 'group-card mb-3' }, row('tahoma-scenarios', 'TaHoma scenarios as switches', 'Switching one on in Apple Home starts the scenario.', h('select', { class: 'form-select', id: 'tahoma-scenarios',
                onchange: (event) => {
                    if (mode === 'some') {
                        state.scenarios = value;
                    }
                    change({ none: undefined, all: true, some: state.scenarios ?? [] }[event.target.value]);
                } }, [['none', 'None'], ['all', 'All'], ['some', 'Only these']].map(([id, label]) => h('option', { value: id, selected: id === mode }, label))))),
            mode === 'some' && names({ id: 'tahoma-scenario', list: value.filter((entry) => typeof entry === 'string'), placeholder: 'Name in the TaHoma app',
                label: 'Name of a scenario', action: 'Add', suggestions: [],
                remove: (index) => change(value.filter((entry) => typeof entry === 'string').filter((_, i) => i !== index)),
                add: (name) => change(addName(value, name)) }));
    }

    function advanced() {
        const config = host.config();
        const cloud = !local();
        const limits = (key) => host.properties[key] ?? {};
        const element = h('details', { open: state.advanced }, h('summary', { onclick: () => {
            state.advanced = !element.open;
        } }, h('h2', {}, 'Advanced'), config.debug === true && pill('Debug log on', 'bad')), h('p', { class: 'text-muted mt-2' }, 'The defaults suit most installations.'),
        h('div', { class: 'group-card' }, numberRow('tahoma-polling', 'Ask for changes every', 'Changes made with a remote control or the TaHoma app appear in Apple Home after this time.'
            + (cloud ? ' Somfy cloud: 10 to 60 seconds.' : ''),
        { value: config.pollingPeriod, unit: 's', placeholder: cloud ? '60' : '5', limits: cloud ? { ...limits('pollingPeriod'), minimum: 10, maximum: 60 } : limits('pollingPeriod'),
            onvalue: (value) => set('pollingPeriod', value) }),
        numberRow('tahoma-refresh', 'Read all states again every', cloud ? 'In case a change was missed. Somfy allows this only once a day (1440). 0 = never.'
            : 'In case a change was missed. 0 = never.',
        { value: config.refreshPeriod, unit: 'min', placeholder: cloud ? '1440' : '5', limits: limits('refreshPeriod'), onvalue: (value) => set('refreshPeriod', value) }),
        !cloud && switchRow('tahoma-tls', 'Skip the certificate check', 'Only if the connection fails with a certificate error. Any device in your network could then pose as your gateway.',
            config.tlsInsecure, (on) => set('tlsInsecure', on || undefined)),
        switchRow('tahoma-debug', 'Debug log', 'Logs commands, states and requests of all devices, for troubleshooting.', config.debug, (on) => {
            set('debug', on || undefined);
            draw();
        })));
        return h('section', {}, element);
    }

    function paint() {
        invalid.clear();
        host.check();
        return [general(), deviceSettings(), hidden(), scenarios(), advanced()].filter(Boolean);
    }

    return {
        draw,
        /** Starts afresh, e.g. for another configuration */
        reset() {
            state = fresh();
            invalid.clear();
        },
        /** Numbers that cannot be saved as entered */
        problems: () => [...invalid.values()],
        /** Opens the settings of a device or type, a new entry if there is none yet */
        edit: addEntry,
        /** Before the page is hidden: forgets invalid fields and entries added without setting anything */
        leave() {
            invalid.clear();
            const entries = deviceEntries(host.config());
            const kept = entries.filter((entry) => Object.keys(entry).length > 1 || !state.added.has(entry.key));
            state.added.clear();
            if (kept.length < entries.length) {
                state.open = -1;
                state.kinds = {};
                host.update(withDeviceEntries(host.config(), kept));
            }
        },
    };
}
