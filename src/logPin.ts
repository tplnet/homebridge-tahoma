import type { Logger } from 'homebridge';

// not within a UUID (event listener, execution)
const PIN = /(?<![\dA-Za-z])\d{4}-\d{4}-(\d{4})(?!\d|-[\da-f]{12})/g;

/** Shortens gateway PINs to their last four digits: 1234-5678-9012 → ****-****-9012 */
export function shortenPins(text: string): string {
    return text.replace(PIN, '****-****-$1');
}

function shorten(value: unknown): unknown {
    if (typeof value === 'string') {
        return shortenPins(value);
    }
    if (value instanceof Error) {
        const text = value.stack ?? String(value);
        const short = shortenPins(text);
        return short === text ? value : short;
    }
    return value;
}

/**
 * The logger of the plugin without complete gateway PINs, because logs are often copied into public issues. The debug
 * log keeps them: they are needed there to tell the gateways apart and to check the configuration.
 */
export function withShortPins(log: Logger): Logger {
    const wrap = (method: 'info' | 'warn' | 'error') => (message: string, ...args: unknown[]) =>
        log[method](shorten(message) as string, ...args.map(shorten));
    return Object.assign({}, log, {
        info: wrap('info'),
        warn: wrap('warn'),
        error: wrap('error'),
        debug: (message: string, ...args: unknown[]) => log.debug(message, ...args),
    });
}
