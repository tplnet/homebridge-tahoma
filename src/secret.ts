/**
 * Password / token in the configuration: the plugin settings save them as "enc:v1:…" instead of plain text, the plugin
 * reads both.
 *
 * The key is random per installation and kept in the file "tahoma-secret.key" in the Homebridge storage directory
 * (next to config.json, readable only by the Homebridge user). It is created by the plugin settings the first time a
 * password or token is saved. A copy of config.json or a screenshot of it cannot be read without that file; a Homebridge
 * backup contains both (so a restored backup keeps working). Without the key file (e.g. a new installation that only
 * got config.json) the password / token has to be entered again. Plain values are still accepted.
 *
 * AES-256-GCM; the IV is derived from the value (HMAC), so the same value always gives the same text and saving the
 * settings again does not change config.json.
 */
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const SECRET_PREFIX = 'enc:v1:';
export const KEY_FILE = 'tahoma-secret.key';

export function isConcealed(value: unknown): value is string {
    return typeof value === 'string' && value.startsWith(SECRET_PREFIX);
}

/**
 * The key of this installation from the storage directory; undefined if there is none yet.
 * With create, a new random key is written first (only the Homebridge user may read it).
 * A key file that others may read (e.g. restored from a backup or copied) is restricted to the Homebridge user again;
 * warn is told about it.
 */
export function loadKey(storagePath: string | undefined, create = false, warn?: (message: string) => void): Buffer | undefined {
    if (!storagePath) {
        return undefined;
    }
    const file = path.join(storagePath, KEY_FILE);
    const read = () => {
        restrictAccess(file, warn);
        const key = Buffer.from(fs.readFileSync(file, 'utf8').trim(), 'hex');
        if (key.length !== 32) {
            throw new Error(`The key file ${file} is damaged. Remove it and enter the password / token again in the plugin settings`);
        }
        return key;
    };
    try {
        return read();
    } catch (error: any) {
        if (error?.code !== 'ENOENT') {
            throw error;
        }
    }
    if (!create) {
        return undefined;
    }
    try {
        fs.writeFileSync(file, randomBytes(32).toString('hex') + '\n', { mode: 0o600, flag: 'wx' });
    } catch (error: any) {
        if (error?.code !== 'EEXIST') {
            throw error;
        }
    }
    return read();
}

/** Makes the key file readable only by its owner (the Homebridge user) if others may read or change it */
function restrictAccess(file: string, warn?: (message: string) => void) {
    if (process.platform === 'win32') {
        return;
    }
    const mode = fs.statSync(file).mode & 0o777;
    if ((mode & 0o077) === 0) {
        return;
    }
    try {
        fs.chmodSync(file, 0o600);
        warn?.(`The key file ${file} could be read by other users (mode ${mode.toString(8)}) – restricted to the Homebridge user.`);
    } catch (error: any) {
        warn?.(`The key file ${file} can be read by other users (mode ${mode.toString(8)}) and could not be restricted `
            + `(${error?.message ?? error}). Make it readable only by the Homebridge user (chmod 600).`);
    }
}

/** Encrypts a password or token with the key; empty, non-string and already encrypted values are returned unchanged */
export function conceal<T>(value: T, key: Buffer): T | string {
    if (typeof value !== 'string' || value === '' || isConcealed(value)) {
        return value;
    }
    const iv = createHmac('sha256', key).update(value, 'utf8').digest().subarray(0, 12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    const data = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
    return SECRET_PREFIX + Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64url');
}

/** Reads a password or token: plain values are returned unchanged, an "enc:v1:" value that cannot be read throws */
export function reveal<T>(value: T, key: Buffer | undefined): T | string {
    if (!isConcealed(value)) {
        return value;
    }
    if (!key) {
        throw new Error(`The password / token in the configuration is saved encrypted, but the key file ${KEY_FILE} is missing `
            + 'in the Homebridge storage directory (e.g. a new installation). Enter it again in the plugin settings');
    }
    try {
        const raw = Buffer.from(value.slice(SECRET_PREFIX.length), 'base64url');
        const decipher = createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12));
        decipher.setAuthTag(raw.subarray(12, 28));
        return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
    } catch {
        throw new Error(`The password / token in the configuration cannot be read with the key file ${KEY_FILE} (saved with `
            + 'another key, e.g. from a different installation). Enter it again in the plugin settings');
    }
}

type SecretFields = { password?: unknown; token?: unknown; additionalGateways?: unknown };

function mapSecrets<C extends SecretFields>(config: C, map: (value: unknown) => unknown): C {
    if (config === null || typeof config !== 'object') {
        return config;
    }
    const result: SecretFields = { ...config };
    for (const field of ['password', 'token'] as const) {
        if (field in result) {
            result[field] = map(result[field]);
        }
    }
    if (Array.isArray(result.additionalGateways)) {
        result.additionalGateways = result.additionalGateways.map((entry) =>
            entry !== null && typeof entry === 'object' && 'token' in entry ? { ...entry, token: map(entry.token) } : entry);
    }
    return result as C;
}

/** Whether a configuration holds a password or token in plain text (then a key is needed to save it encrypted) */
export function hasPlainSecret(config: SecretFields): boolean {
    let found = false;
    mapSecrets(config, (value) => {
        found ||= typeof value === 'string' && value !== '' && !isConcealed(value);
        return value;
    });
    return found;
}

/** A configuration with its password / tokens encrypted (for saving) */
export function concealConfig<C extends SecretFields>(config: C, key: Buffer): C {
    return mapSecrets(config, (value) => conceal(value, key));
}

/** A configuration with its password / tokens readable; a value that cannot be read is replaced by '' (to be entered again) */
export function revealConfig<C extends SecretFields>(config: C, key: Buffer | undefined): C {
    return mapSecrets(config, (value) => {
        try {
            return reveal(value, key);
        } catch {
            return '';
        }
    });
}
