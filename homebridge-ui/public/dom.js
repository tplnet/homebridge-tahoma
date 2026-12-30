// Drawing helpers shared by the tabs of the settings page

/** Creates an element; text is always set as text, never as HTML */
export function h(tag, props = {}, ...children) {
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
    element.append(...children.flat(Infinity).filter((child) => child !== undefined && child !== null && child !== false));
    return element;
}

export const button = (label, style, onclick, disabled = false) => h('button', { type: 'button', class: 'btn ' + style, onclick, disabled }, label);

export const section = (title, ...children) => h('section', {}, h('h2', { class: 'h5' }, title), ...children);

const ICONS = {
    gateway: 'M6 10h12a3 3 0 0 1 3 3v2a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3v-2a3 3 0 0 1 3-3zM7 14h.01M11 14h6M8 6.5a6 6 0 0 1 8 0',
    cloud: 'M7 18.5a4.5 4.5 0 0 1-.6-8.96 6 6 0 0 1 11.5 1.5 3.8 3.8 0 0 1-.4 7.46z',
    shutter: 'M4 3.5h16M5.5 3.5v17M18.5 3.5v17M5.5 7h13M5.5 10.5h13M5.5 14h13M10 17.5h4',
    awning: 'M4 4h16l1.5 8h-19zM2.5 12a3.2 3.2 0 0 0 6.35 0 3.2 3.2 0 0 0 6.3 0 3.2 3.2 0 0 0 6.35 0M8.8 4l-.4 8M15.2 4l.4 8M5 16v4.5M19 16v4.5',
    blind: 'M4 3.5h16M6 7.5l12 1.5M6 11.5l12 1.5M6 15.5l12 1.5M12 3.5v17',
    window: 'M5 3.5h14v17H5zM12 3.5v17M5 12h14',
    garage: 'M3.5 20.5V9L12 3.5 20.5 9v11.5M7 20.5V12h10v8.5M7 15h10M7 18h10',
    gate: 'M4 20.5v-14M20 20.5v-14M4 9.5h16M4 17.5h16M8 9.5v8M12 9.5v8M16 9.5v8',
    light: 'M9 17.5h6M10 20.5h4M8.5 14.5a6 6 0 1 1 7 0c-.6.5-.9 1.1-.9 1.8v1.2H9.4v-1.2c0-.7-.3-1.3-.9-1.8z',
    power: 'M12 3.5v8M7 6.5a7.5 7.5 0 1 0 10 0',
    heating: 'M10 13.5V5.5a2 2 0 1 1 4 0v8a4 4 0 1 1-4 0zM12 9v7',
    alarm: 'M12 3l7.5 3v5.5c0 4.5-3 7.7-7.5 9.5-4.5-1.8-7.5-5-7.5-9.5V6zM9 12l2.2 2.2L15.2 10',
    lock: 'M6 11h12v9.5H6zM8.5 11V8a3.5 3.5 0 1 1 7 0v3M12 15v2',
    sensor: 'M12 12h.01M8.5 15.5a5 5 0 0 1 0-7M15.5 8.5a5 5 0 0 1 0 7M5.6 18.4a9 9 0 0 1 0-12.8M18.4 5.6a9 9 0 0 1 0 12.8',
    eye: 'M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12zM9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
    device: 'M4 7.5l8-4 8 4v9l-8 4-8-4zM4 7.5l8 4 8-4M12 11.5v9',
};
const ICON_OF_CLASS = {
    RollerShutter: 'shutter', Shutter: 'shutter', SwingingShutter: 'shutter', AdjustableSlatsRollerShutter: 'blind', VenetianBlind: 'blind', ExteriorVenetianBlind: 'blind',
    Screen: 'shutter', ExteriorScreen: 'shutter', Curtain: 'window', Window: 'window', WindowHandle: 'window', Awning: 'awning', Pergola: 'awning', GarageDoor: 'garage',
    Gate: 'gate', Light: 'light', OnOff: 'power', HeatingSystem: 'heating', WaterHeatingSystem: 'heating', ExteriorHeatingSystem: 'heating', TemperatureSensor: 'heating',
    Alarm: 'alarm', Siren: 'alarm', DoorLock: 'lock',
};

function icon(name) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('class', 'icon');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', ICONS[name]);
    svg.append(path);
    return svg;
}

/** Tile with an icon ('gateway', 'cloud') or the icon of a device class */
export const tile = (name) => h('span', { class: 'tile' }, icon(ICONS[name] ? name : ICON_OF_CLASS[name] ?? (/Sensor$/.test(name) ? 'sensor' : 'device')));

/** Status as a coloured label: '' (grey), 'ok', 'bad', 'warn' or 'own' (accent) */
export const pill = (label, kind = '') => h('span', { class: 'pill ' + kind }, label);

/** Reminder that the debug log of a device is on, in a line of its own */
export const debugNote = () => h('span', { class: 'debug-on' }, pill('Debug log on', 'bad'));

/**
 * Field for a token or password: hidden, an eye button shows it. `shown` (a Set of field IDs) keeps that while the page
 * is drawn again. `what`: name of the value for the button; `props` like for h().
 */
export function secretField(what, shown, props) {
    const input = h('input', { class: 'form-control', autocomplete: 'new-password', autocapitalize: 'off', spellcheck: 'false', ...props,
        type: shown.has(props.id) ? 'text' : 'password' });
    const eye = h('button', { type: 'button', class: 'eye', title: 'Show ' + what, 'aria-label': 'Show ' + what, 'aria-pressed': String(shown.has(props.id)),
        onclick: () => {
            const show = !shown.has(props.id);
            shown[show ? 'add' : 'delete'](props.id);
            input.type = show ? 'text' : 'password';
            eye.setAttribute('aria-pressed', String(show));
        } }, icon('eye'));
    return h('div', { class: 'secret' }, input, eye);
}

/** Switch; `props` like for h() */
export const toggle = (props) => h('input', { type: 'checkbox', role: 'switch', class: 'switch', ...props });

/**
 * Returns a function that draws `root` again with the elements from `paint()`. Drawing replaces the elements, so it
 * waits while the mouse button is pressed (the click would be lost) and keeps the cursor in the field with the same ID.
 */
export function createDraw(root, paint) {
    let pressed = false;
    let later = false;
    function draw() {
        if (pressed) {
            later = true;
            return;
        }
        later = false;
        const active = root.contains(document.activeElement) ? document.activeElement : undefined;
        const hasCursor = (field) => ['text', 'password'].includes(field?.type);
        const cursor = hasCursor(active) ? [active.selectionStart, active.selectionEnd] : undefined;
        root.replaceChildren(...paint());
        if (active?.id) {
            const field = document.getElementById(active.id);
            field?.focus({ preventScroll: true });
            if (cursor && hasCursor(field)) {
                field.setSelectionRange(...cursor);
            }
        }
    }
    root.addEventListener('pointerdown', () => {
        pressed = true;
    });
    const release = () => {
        pressed = false;
        if (later) {
            draw();
        }
    };
    for (const type of ['pointerup', 'pointercancel']) {
        window.addEventListener(type, () => setTimeout(release));
    }
    // The list of a <select> belongs to the system: the page does not notice there that the mouse button is released.
    // Only for these: the change of a text field comes while the button that is clicked next is pressed.
    root.addEventListener('change', (event) => {
        if (event.target.tagName === 'SELECT') {
            pressed = false;
        }
    }, true);
    window.addEventListener('pointermove', (event) => {
        if (pressed && event.buttons === 0) {
            release();
        }
    });
    return draw;
}
