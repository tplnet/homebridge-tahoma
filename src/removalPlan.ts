/**
 * Which cached accessories are removed after a device discovery.
 *
 * - hidden: devices the user hid on purpose (`exclude`) – always removed, a deliberate configuration change.
 * - missing: accessories the gateways no longer report (all kept while a gateway does not answer or, with the
 *   local API, reports no devices at all).
 *   If more than half of all accessories (at least 3) would
 *   disappear at once, something is probably wrong (gateway, changed IDs) – they are kept (safety stop).
 *   An empty device list is kept as well, whatever the number of accessories: a gateway that answers without
 *   any device is far more likely to have a problem than an installation where every device was removed.
 */
export interface RemovalPlan<T> {
    hidden: T[];
    missing: T[];
    keepMissing: boolean;
}

export function planRemoval<T extends { UUID: string }>(cached: T[], reported: Set<string>, hidden: Set<string>,
    incomplete = false, noDevices = false): RemovalPlan<T> {
    const gone = cached.filter((accessory) => !reported.has(accessory.UUID));
    const hiddenAccessories = gone.filter((accessory) => hidden.has(accessory.UUID));
    const missing = gone.filter((accessory) => !hidden.has(accessory.UUID));
    return {
        hidden: hiddenAccessories,
        missing,
        // incomplete: a gateway did not answer – its devices are missing from the list, keep everything
        // noDevices: the gateways answered, but without a single device
        keepMissing: missing.length > 0 && (incomplete || noDevices || (missing.length >= 3 && missing.length * 2 > cached.length)),
    };
}
