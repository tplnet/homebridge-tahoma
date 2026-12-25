import { API, Characteristic, DynamicPlatformPlugin, Logger, PlatformAccessory, PlatformConfig, Service } from 'homebridge';

import { PLATFORM_NAME, PLUGIN_NAME } from './settings.js';
import { parseNameList } from './configList.js';
import { planRemoval } from './removalPlan.js';
import { loadMapper } from './mapperLoader.js';
import { DEFAULT_EXCLUDE } from './defaultExclude.js';
import { Client, Device, Execution, Action } from './overkiz/index.js';
import defaultTranslations from './lang/en.json' with { type: 'json' };
import SceneMapper from './SceneMapper.js';
import { CustomCharacteristics } from './CustomCharacteristics.js';
import { BLUE, GREY, RESET } from './colors.js';
import { hapName, isDefaultLabel, isDefaultName } from './hapName.js';
import { loadKey, reveal } from './secret.js';
import { withShortPins } from './logPin.js';


export let Services: typeof Service;
export let Characteristics: typeof Characteristic;

/** One entry of the settings for single devices (`devicesConfig`): `key` names the device, the rest are its settings */
export type DeviceConfig = { key?: string } & Record<string, any>;

const DEFAULT_RETRY_DELAY = 60;
const MAX_RETRY_DELAY = 300;

/**
 * HomebridgePlatform
 * This class is the main constructor for your plugin, this is where you should
 * parse the user config and discover/register accessories with Homebridge.
 */
/** Services supported in version 3: Somfy TaHoma only (local API and Somfy cloud, incl. the old aliases) */
export const SOMFY_SERVICES = ['local', 'somfy_europe', 'somfy_australia', 'somfy_north_america', 'tahoma', 'tahoma_switch', 'connexoon',
    'connexoon_rts'];

export class Platform implements DynamicPlatformPlugin {
    // this is used to track restored cached accessories
    private readonly accessories: PlatformAccessory[] = [];
    /** Client of the first gateway (also used for the scenarios of the Somfy cloud) */
    public readonly client!: Client;
    /** One client per gateway: the first one and the additional gateways (local API) */
    private readonly clients: Client[] = [];
    private readonly gatewayLabels: string[] = [];
    /** Gateway client of each device, by deviceURL */
    private readonly clientByURL = new Map<string, Client>();

    private readonly exclude: Array<string>;
    private readonly exposeScenarios: boolean | Array<string>;
    /** Settings for single devices (`devicesConfig`), by name, widget, class or ID */
    public readonly devicesConfig: Record<string, DeviceConfig> = {};

    /** Commands collected within 100 ms, one execution per gateway */
    private readonly executionPromises = new Map<Client, any>();
    private retryDelay = DEFAULT_RETRY_DELAY;
    /** Gateways (index) that reported no devices at the last try: logged once */
    private emptyGateways = new Set<number>();
    // UUIDs already mapped: a discovery retry after a partial failure must not build them twice
    // (that would attach duplicate state listeners)
    private readonly mapped = new Set<string>();

    public readonly log: Logger;

    constructor(log: Logger, public readonly config: PlatformConfig, public readonly api: API) {
        // complete gateway PINs only in the debug log
        log = config['debug'] ? log : withShortPins(log);
        this.log = log;
        Services = this.api.hap.Service;
        Characteristics = this.api.hap.Characteristic;
        new CustomCharacteristics(this.api.hap);
        this.log.debug('Finished initializing platform:', this.config.name);

        // Entries may contain the name from the TaHoma app or the name shown in Apple Home / the log
        // One name per entry; "a, b" and quotes are accepted as well (see configList.ts)
        this.exclude = parseNameList(config.exclude);
        this.exclude.push(...DEFAULT_EXCLUDE);
        this.exposeScenarios = Array.isArray(config.exposeScenarios) ? parseNameList(config.exposeScenarios) : config.exposeScenarios;
        // Entries without a device name (e.g. an empty entry saved by the settings form up to version 3.2) apply to nothing: skip them
        // A name or type given twice: only the last entry applies
        config.devicesConfig?.filter((x: DeviceConfig) => typeof x?.key === 'string' && x.key.trim() !== '')
            .forEach((x: DeviceConfig & { key: string }) => {
                const key = x.key.trim();
                if (this.devicesConfig[key] !== undefined) {
                    log.warn(`Settings for single devices (devicesConfig): "${key}" appears more than once – only the last entry is used.`,
                        'Combine the entries into one.');
                }
                this.devicesConfig[key] = x;
            });

        const logger = Object.assign({}, log, {
            debug: (message: string, ...args: unknown[]) => {
                if (config['debug']) {
                    log.info('\x1b[90m', message, ...args);
                } else {
                    log.debug(message, ...args);
                }
            },
        });
        // Somfy TaHoma only (local API and Somfy cloud). Other Overkiz services are refused with a
        // clear message; the platform then stays inactive, so the cached accessories are kept.
        const service = String(config['service'] ?? 'somfy_europe').toLowerCase();
        if (!SOMFY_SERVICES.includes(service)) {
            this.log.error(`The service '${config['service']}' is not supported: this plugin connects to Somfy TaHoma only `
                + '(local API and Somfy cloud). It does nothing, your accessories are kept. See "Supported systems" in the README.');
            return;
        }
        const clientConfig = (user: string, password: string, pin?: string) => ({
            service,
            user,
            password,
            pin,
            tlsInsecure: config['tlsInsecure'],
            pollingPeriod: config['pollingPeriod'],
            execPollingPeriod: config['execPollingPeriod'],
            refreshPeriod: config['refreshPeriod'],
        });
        // password / tokens may be saved encrypted ("enc:v1:…") with the key of this installation, see secret.ts
        let key: Buffer | undefined;
        try {
            key = loadKey(this.api.user.storagePath(), false, (message) => this.log.warn(message));
        } catch (error: any) {
            this.log.error(error?.message ?? String(error));
        }
        try {
            // gateway / token (names of homebridge-tahoma-local) are accepted as aliases for the local API
            const user = config['user'] ?? config['gateway'];
            const password = reveal(config['password'] ?? config['token'], key);
            (this as { client: Client }).client = new Client(logger, clientConfig(user, password, config['gatewayPin']));
            this.clients.push(this.client);
            this.gatewayLabels.push(service === 'local' ? 'Gateway ' + user : 'Somfy cloud');
        } catch (error: any) {
            // e.g. missing credentials or an invalid gateway PIN / IP address: a clear message instead of a crash
            this.log.error((error?.message ?? String(error)) + ' – the plugin does nothing until the configuration is fixed.');
            return;
        }
        // Further gateways of the same installation (TaHoma 2.8: up to three boxes), local API only
        const additional = Array.isArray(config['additionalGateways']) ? config['additionalGateways']
            .filter((entry) => typeof entry?.gateway === 'string' && entry.gateway.trim() !== '') : [];
        if (additional.length > 0 && service !== 'local') {
            this.log.warn('additionalGateways is only used with the local API – with the Somfy cloud your account already '
                + 'includes all gateways of the installation. The entries are ignored.');
        } else {
            for (const entry of additional) {
                const gateway = entry.gateway.trim();
                if (this.gatewayLabels.includes('Gateway ' + gateway)) {
                    this.log.warn('Gateway ' + gateway + ' is configured twice – the second entry is ignored.');
                    continue;
                }
                try {
                    this.clients.push(new Client(logger, clientConfig(gateway, String(reveal(entry.token, key) ?? '').trim(), entry.pin)));
                    this.gatewayLabels.push('Gateway ' + gateway);
                } catch (error: any) {
                    this.log.error('Additional gateway ' + gateway + ': ' + (error?.message ?? String(error))
                        + ' – this gateway is skipped.');
                }
            }
        }

        // When this event is fired it means Homebridge has restored all cached accessories from disk.
        // Dynamic Platform plugins should only register new accessories after this event was fired,
        // in order to ensure they weren't added to homebridge already. This event can also be used
        // to start discovery of new accessories.
        this.api.on('didFinishLaunching', () => {
            log.debug('Executed didFinishLaunching callback');
            // run the method to discover / register your devices as accessories
            this.discoverDevices().catch((error) => this.log.error('Device discovery failed:', error));
        });
    }

    /**
     * This function is invoked when homebridge restores cached accessories from disk at startup.
     * It should be used to setup event handlers for characteristics and update respective values.
     */
    configureAccessory(accessory: PlatformAccessory): void {
        if (!this.accessories.map((a) => a.UUID).includes(accessory.UUID)) {
            this.accessories.push(accessory);
        }
    }

    /**
     * This is an example method showing how to register discovered accessories.
     * Accessories must only be registered once, previously created accessories
     * must not be registered again to prevent "duplicate UUID" errors.
     */
    async discoverDevices() {
        try {
            const uuids = Array<string>();
            // devices and scenarios hidden on purpose by the configuration
            const hidden = new Set<string>();
            const renamed = Array<PlatformAccessory>();
            // Devices of all gateways; a gateway that does not answer keeps its accessories (nothing is removed)
            const results = await Promise.all(this.clients.map((client, index) => client.getDevices()
                .then((list) => ({ client, index, list, error: undefined as unknown }))
                .catch((error) => ({ client, index, list: [] as Device[], error }))));
            const failed = results.filter((result) => result.error !== undefined);
            if (failed.length === results.length) {
                throw failed[0].error;
            }
            for (const result of failed) {
                this.log.warn(this.gatewayLabels[result.index] + ': ' + (result.error?.message ?? String(result.error))
                    + ' – its devices stay as they are until it answers again.');
            }
            // Local API: a gateway normally reports at least itself, so an empty list means that it is still starting. Treated
            // like a gateway that does not answer. Not with the Somfy cloud: the list may only be read once per day.
            const empty = results.filter((result) => result.error === undefined && result.client.isLocal && result.list.length === 0);
            for (const result of empty) {
                const message = this.gatewayLabels[result.index] + ' reported no devices (still starting?) – its accessories stay as they '
                    + `are, next try in ${this.retryDelay} sec.`;
                if (this.emptyGateways.has(result.index)) {
                    this.log.debug(message);
                } else {
                    this.log.warn(message, 'Further tries are only shown in the debug log.');
                }
            }
            this.emptyGateways = new Set(empty.map((result) => result.index));
            const incomplete = failed.length > 0 || empty.length > 0;
            const devices = Array<Device>();
            const seen = new Set<string>();
            for (const result of results) {
                for (const device of result.list) {
                    if (seen.has(device.uuid)) {
                        // e.g. a gateway that shows the devices of the whole installation
                        this.log.debug(`Device ${device.label} is reported by several gateways – using the first one`);
                        continue;
                    }
                    seen.add(device.uuid);
                    this.clientByURL.set(device.deviceURL, result.client);
                    devices.push(device);
                }
            }
            this.log.debug(devices.length + ' devices discovered');
            if (incomplete) {
                // try again later for the gateways that did not answer or reported no devices
                setTimeout(this.discoverDevices.bind(this), this.retryDelay * 1000);
                this.retryDelay = Math.min(this.retryDelay * 2, MAX_RETRY_DELAY);
            }

            // Safety stop: if none of the cached accessories matches a device of the gateway, the device IDs have
            // changed (e.g. switch between cloud and local API) or something is wrong. Creating new accessories
            // and removing the old ones would make Apple Home lose all rooms, scenes and automations.
            const cachedUuids = new Set(this.accessories.map((accessory) => accessory.UUID));
            if (cachedUuids.size > 0 && devices.length > 0 && !devices.some((device) => cachedUuids.has(device.uuid))) {
                this.log.error(`Safety stop: none of the ${cachedUuids.size} cached accessories matches one of the `
                    + `${devices.length} devices of the gateway. Nothing is created or removed, so your accessories, rooms and `
                    + 'automations stay as they are. If you switched between the Somfy cloud and the local API on purpose, '
                    + 'remove the cached accessories of this bridge in the Homebridge UI (Settings → Remove cached accessories) '
                    + 'and restart; otherwise please report this with the log.');
                return;
            }

            // loop over the discovered devices and register each one if it has not already been registered
            for (const device of devices) {
                if (
                    this.exclude.includes(device.definition.uiClass) ||
                    this.exclude.includes(device.definition.widgetName) ||
                    this.exclude.includes(device.controllableName) ||
                    this.exclude.includes(device.label) ||
                    this.exclude.includes(hapName(device.label)) ||
                    this.exclude.includes(device.protocol)
                ) {
                    hidden.add(device.uuid);
                    continue;
                }

                // see if an accessory with the same uuid has already been registered and restored from
                // the cached devices we stored in the `configureAccessory` method above
                let accessory = this.accessories.find(accessory => accessory.UUID === device.uuid);

                if (accessory) {
                    // the accessory already exists: fix a cached name that HomeKit does not accept
                    if (isDefaultLabel(device.label) && !isDefaultName(accessory.displayName)) {
                        // The gateway reports its default name (e.g. after a restart, before the names from the
                        // TaHoma app are synchronised again): keep the name we already have
                        this.log.debug(`Gateway reports default name '${device.label}' for '${accessory.displayName}', keeping it`);
                    } else {
                        this.renameCachedAccessory(accessory, hapName(device.label), renamed);
                    }
                } else {
                    // the accessory does not yet exist, so we need to create it
                    this.log.info('Create accessory:', device.label);
                    accessory = new this.api.platformAccessory(hapName(device.label), device.uuid);
                    //accessory.context.device = device;
                    this.configureAccessory(accessory);
                    this.api.registerPlatformAccessories(PLUGIN_NAME, PLATFORM_NAME, [accessory]);
                }

                this.log.info(`Configure device ${BLUE}${accessory.displayName}${RESET}`);
                this.log.info(`${GREY}  ${device.definition.uiClass} > ${device.definition.widgetName}`);

                // Most specific mapper first; a device type without its own mapper gets the generic one
                const { uiClass, widgetName } = device.definition;
                const mapper = await loadMapper(uiClass, widgetName, device.uniqueName);
                if (!this.mapped.has(device.uuid)) {
                    try {
                        new mapper(this, accessory, device).build();
                        this.mapped.add(device.uuid);
                    } catch (error: any) {
                        // One device must not stop the others from being set up
                        this.log.error(`Unable to set up ${device.label} (${uiClass} > ${widgetName}):`, error?.message ?? error);
                    }
                }

                uuids.push(device.uuid);
            }


            let scenariosFailed = false;
            if (this.exposeScenarios) {
                // Scenarios are optional: a failure here must not abort device discovery
                const actionGroups = await this.client.getActionGroups().catch((error) => {
                    // Not "no scenarios": their switches would be removed from Apple Home
                    scenariosFailed = true;
                    this.log.warn('Unable to load scenarios, no accessory is removed until the next start:', error);
                    return [];
                });

                for (const actionGroup of actionGroups) {
                    if (this.exclude.includes(actionGroup.label) || this.exclude.includes(hapName(actionGroup.label, 'Scenario'))) {
                        hidden.add(actionGroup.oid);
                        continue;
                    }
                    if (actionGroup.label.startsWith('internal:') || actionGroup.label === '') {
                        continue;
                    }
                    // A list of names exposes only these scenarios
                    if (Array.isArray(this.exposeScenarios) && !this.exposeScenarios.includes(actionGroup.label) &&
                        !this.exposeScenarios.includes(hapName(actionGroup.label, 'Scenario'))) {
                        hidden.add(actionGroup.oid);
                        continue;
                    }

                    let accessory = this.accessories.find(accessory => accessory.UUID === actionGroup.oid);

                    if (accessory) {
                        this.renameCachedAccessory(accessory, hapName(actionGroup.label, 'Scenario'), renamed);
                    } else {
                        // the accessory does not yet exist, so we need to create it
                        this.log.info('Create accessory', actionGroup.label);
                        accessory = new this.api.platformAccessory(hapName(actionGroup.label, 'Scenario'), actionGroup.oid);
                        this.configureAccessory(accessory);
                        this.api.registerPlatformAccessories(PLUGIN_NAME, PLATFORM_NAME, [accessory]);
                    }

                    this.log.info('Map scene', accessory.displayName);

                    if (!this.mapped.has(actionGroup.oid)) {
                        new SceneMapper(this, accessory, actionGroup);
                        this.mapped.add(actionGroup.oid);
                    }
                    uuids.push(actionGroup.oid);
                }
            }

            if (renamed.length > 0) {
                // persist the new names in the accessory cache
                this.api.updatePlatformAccessories(renamed);
            }

            // Hidden on purpose (exclude, scenario list): removed. Missing from the gateway: safety stop applies.
            const noDevices = devices.length === 0;
            const plan = planRemoval(this.accessories, new Set(uuids), hidden, incomplete || scenariosFailed, noDevices);
            if (plan.hidden.length > 0) {
                this.log.info('Remove hidden accessories (Hidden devices and scenarios): '
                    + plan.hidden.map((accessory) => accessory.displayName).join(', '));
                this.api.unregisterPlatformAccessories(PLUGIN_NAME, PLATFORM_NAME, plan.hidden);
            }
            if (plan.keepMissing && (incomplete || scenariosFailed)) {
                this.log.debug('Kept while a gateway does not answer or the scenarios could not be loaded: '
                    + plan.missing.map((accessory) => accessory.displayName).join(', '));
            } else if (plan.keepMissing && noDevices) {
                // Safety stop (Somfy cloud): an empty answer removes nothing, also with only one or two accessories
                this.log.warn(`Safety stop: the gateway reported no devices, the ${plan.missing.length} accessories are kept: `
                    + plan.missing.map((accessory) => accessory.displayName).join(', ')
                    + '. They are checked again at the next start. If you removed all devices in the TaHoma app on purpose, '
                    + 'remove them in the Homebridge UI (Settings → Remove single cached accessory).');
            } else if (plan.keepMissing) {
                // Safety stop: more than half of the accessories would disappear at once - keep them
                this.log.warn(`Safety stop: ${plan.missing.length} of ${this.accessories.length} accessories are no longer `
                    + 'reported by the gateway, they are kept: ' + plan.missing.map((accessory) => accessory.displayName).join(', ')
                    + '. If you removed these devices in the TaHoma app on purpose, remove them in the Homebridge UI '
                    + '(Settings → Remove single cached accessory).');
            } else if (plan.missing.length > 0) {
                this.log.info('Remove accessories no longer reported by the gateway: '
                    + plan.missing.map((accessory) => accessory.displayName).join(', '));
                this.api.unregisterPlatformAccessories(PLUGIN_NAME, PLATFORM_NAME, plan.missing);
            }
            if (!incomplete) {
                this.retryDelay = DEFAULT_RETRY_DELAY;
            }

            // Cloud: getDevices() only returns the stored snapshot, which can be stale for changes
            // made outside HomeKit. Refresh once now (fresh session, within the 1/day limit) instead
            // of waiting a full refreshPeriod. Not needed locally (devices were just read from the
            // gateway) and skipped when the periodic refresh is disabled (refreshPeriod: 0).
            if (!this.client.isLocal && this.config['refreshPeriod'] !== 0) {
                this.client.refreshAllStates().catch((error: any) =>
                    this.log.debug('Initial state refresh failed:', error?.message ?? error));
            }
        } catch (error: any) {
            // a rejected token has already been reported by the client ("Token rejected by gateway …")
            if (!String(error?.message ?? error).includes('401')) {
                this.log.error(error);
            }
            this.log.error('Retry in ' + this.retryDelay + ' sec...');
            setTimeout(this.discoverDevices.bind(this), this.retryDelay * 1000);
            this.retryDelay = Math.min(this.retryDelay * 2, MAX_RETRY_DELAY);
        }
    }

    /**
     * Give a cached accessory a HomeKit compatible name (see hapName), e.g. "Büro kl." -> "Büro kl".
     */
    private renameCachedAccessory(accessory: PlatformAccessory, name: string, renamed: Array<PlatformAccessory>) {
        if (accessory.displayName !== name) {
            // Either renamed in the TaHoma app or adjusted to the naming rules of Apple Home (see hapName)
            this.log.info(`Rename accessory '${accessory.displayName}' to '${name}'`);
            accessory.updateDisplayName(name);
            renamed.push(accessory);
        }
    }

    /*
        action: The action to execute
    */
    public executeAction(label: string, action: Action, highPriority = false, standalone = false) {
        const client = this.clientFor(action.deviceURL);
        if (standalone) {
            // Run action in standalone execution
            return client.execute(highPriority ? 'apply/highPriority' : 'apply', new Execution(label + ' - Apple Home', action));
        }
        // Commands within 100 ms (e.g. an Apple Home scene) go to each gateway as one execution
        let pending = this.executionPromises.get(client);
        if (pending) {
            pending.execution.addAction(action);
            pending.execution.label = 'Execute scene (' + pending.execution.actions.length + ' devices) - Apple Home';
        } else {
            pending = new Promise((resolve, reject) => {
                setTimeout(() => {
                    const execution = this.executionPromises.get(client).execution;
                    this.executionPromises.delete(client);
                    client.execute(highPriority ? 'apply/highPriority' : 'apply', execution).then(resolve).catch(reject);
                }, 100);
            });
            pending.execution = new Execution(label + ' - Apple Home', action);
            this.executionPromises.set(client, pending);
        }
        return pending;
    }

    /** Client of the gateway that reports the device (the first gateway if unknown) */
    public clientFor(deviceURL: string): Client {
        return this.clientByURL.get(deviceURL) ?? this.client;
    }

    /**
     * Human readable label of a command, e.g. "setClosure.30" -> "Close 30%" (with the Somfy cloud shown in the TaHoma app history).
     */
    public translate(label: string): string {
        const path = label.split('.');
        let translation: any = defaultTranslations;
        for (const key of path) {
            if (typeof translation === 'object' && key in translation) {
                translation = translation[key];
            } else if (typeof translation === 'string') {
                if (translation.includes(':param')) {
                    translation = translation.replace(':param', key);
                }
                return translation;
            }
        }
        return typeof translation === 'string' ? translation : label;
    }
}
