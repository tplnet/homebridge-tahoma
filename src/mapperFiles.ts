import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MAPPERS = path.join(path.dirname(fileURLToPath(import.meta.url)), 'mappers');

/**
 * True if the plugin has a mapper for this device type (same places as `loadMapper`); without one, a device only gets
 * the generic mapper and has no function in Apple Home. Looks for the file only, so that the settings page does not
 * have to load the mappers.
 */
export function hasMapper(uiClass: string, widgetName: string, uniqueName: string): boolean {
    return [[uiClass, widgetName, uniqueName], [uiClass, widgetName], [uiClass]]
        .filter((parts) => parts.every((part) => /^\w+$/.test(part)))
        .some((parts) => fs.existsSync(path.join(MAPPERS, ...parts) + '.js'));
}
