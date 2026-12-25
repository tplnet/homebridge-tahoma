import { Characteristics, Services } from './Platform.js';
import type { CharacteristicValue, Logger, PlatformAccessory, Service } from 'homebridge';
import { Device, State, Command, Action, ExecutionState } from './overkiz/index.js';
import { Platform, DeviceConfig } from './Platform.js';
import { GREY } from './colors.js';
import { hapName } from './hapName.js';

export default abstract class Mapper {
    private static readonly TERMINAL_STATES: Array<ExecutionState> = [
        ExecutionState.COMPLETED, ExecutionState.FAILED, ExecutionState.TIMED_OUT, ExecutionState.NOT_TRANSMITTED,
    ];

    protected log: Logger;
    private postponeTimer: NodeJS.Timeout | null = null;
    private debounceTimer: NodeJS.Timeout | null = null;
    protected stateless = false;
    protected deviceDebug = false;
    //protected config: Record<string, string | boolean | number> = {};
    private executionId: string | undefined;
    // Commands of setters called within 100 ms are sent as one action
    private actionPromise: (Promise<Action> & { action: Action }) | null = null;
    // Commands started by this mapper that have not reached a terminal state yet.
    // Tracked synchronously so isIdle is reliable during the batch window, before
    // the execId is known (prevents a stale server echo overwriting a new value).
    private inFlight = 0;
    /** Latest command sent: a command replaced by a newer one no longer changes what is shown */
    protected latestAction: Action | undefined;
    protected expectedStates: Array<string> = [];

    constructor(
        protected readonly platform: Platform,
        protected readonly accessory: PlatformAccessory,
        protected readonly device: Device,
    ) {
        this.log = this.platform.log;
    }

    public build() {
        const config: DeviceConfig = Object.assign({},
            this.platform.devicesConfig[this.device.definition.uiClass],
            this.platform.devicesConfig[this.device.definition.widgetName],
            this.platform.devicesConfig[this.device.label],
            // name shown in Apple Home and in the log ("Configure device ..."), may differ slightly from the TaHoma app
            this.platform.devicesConfig[this.accessory.displayName],
            this.platform.devicesConfig[this.device.uuid],
        );
        this.stateless = this.device.states.length === 0 ||
            (this.expectedStates.length > 0 && !this.expectedStates.some((state) => this.device.hasState(state)));
        this.deviceDebug = config.debug === true;
        this.applyConfig(config);
        if (this.deviceDebug) {
            this.logDeviceDetails();
        }
        if (Object.keys(config).length > 0) {
            delete config.key;
            if (this.platform.config.debug) {
                this.log.info(`${GREY}  Config: `, JSON.stringify(config));
            } else {
                this.log.debug('  Config: ', JSON.stringify(config));
            }
        }

        const services = this.registerServices();

        const info = this.accessory.getService(Services.AccessoryInformation);
        if (info) {
            // The accessory name is already HomeKit compatible and kept when the gateway reports a default name
            info.setCharacteristic(Characteristics.Name, this.accessory.displayName);
            info.setCharacteristic(Characteristics.Manufacturer, this.device.manufacturer);
            info.setCharacteristic(Characteristics.Model, this.device.model);
            info.setCharacteristic(Characteristics.SerialNumber, this.device.address.substring(0, 64));
            services.push(info);
        }

        this.accessory.services.forEach((service) => {
            if (!services.find((s) => s.UUID === service.UUID && s.subtype === service.subtype)) {
                this.accessory.removeService(service);
            }
        });

        if (!this.stateless) {
            // Init and register states changes
            this.onStatesChanged(this.device.states, true);
            this.device.on('states', states => this.onStatesChanged(states));

            // Sensors attached to this device (temperature, energy consumption) are not exposed
            // as accessories or services of their own: their states are forwarded to this mapper,
            // which shows them on its main service (e.g. CurrentTemperature, TotalConsumption).
            // A separate sensor mapper would duplicate these values in HomeKit.
            this.device.sensors.forEach((sensor) => {
                this.onStatesChanged(sensor.states, true);
                sensor.on('states', states => this.onStatesChanged(states));
            });
        }
    }

    /**
     * Helper methods
     */

    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    protected applyConfig(config: DeviceConfig) {
        //
    }

    protected registerService(type: any, subtype?: string): Service {
        let service: Service;
        const name = subtype ? hapName(this.translate(subtype)) : this.accessory.displayName;
        if (subtype) {
            service = this.accessory.getServiceById(type, subtype) || this.accessory.addService(type, name, subtype);
        } else {
            service = this.accessory.getService(type) || this.accessory.addService(type);
        }
        service.setCharacteristic(Characteristics.Name, name);
        return service;
    }

    private translate(value: string) {
        switch (value) {
            case 'boost': return 'Boost';
            case 'drying': return 'Drying';
            default: return value.charAt(0).toUpperCase() + value.slice(1);
        }
    }

    protected debounce<T extends CharacteristicValue>(task: (value: T) => Promise<unknown>, immediate: Array<T> = []) {
        return async (value: CharacteristicValue) => {
            if (this.debounceTimer !== null) {
                clearTimeout(this.debounceTimer);
                this.debounceTimer = null;
            }
            if (immediate.includes(value as T)) {
                await task.bind(this, value as T)();
            } else {
                this.debounceTimer = setTimeout(async () => {
                    this.debounceTimer = null;
                    task.bind(this, value as T)().catch(() => null);
                }, 500);
            }
        };
    }

    /** A value set in Apple Home waits to be sent (sliders: 500 ms) */
    protected get hasPendingRequest() {
        return this.debounceTimer !== null;
    }

    protected postpone(task: (...args: any[]) => unknown, ...args: unknown[]) {
        if (this.postponeTimer !== null) {
            clearTimeout(this.postponeTimer);
        }
        this.postponeTimer = this.later(() => {
            this.postponeTimer = null;
            return task.bind(this, ...args)();
        }, 500);
    }

    /** setTimeout for a device: an unexpected error is logged. Nobody else would catch it, it would end the child bridge */
    protected later(task: () => unknown, delay: number): NodeJS.Timeout {
        return setTimeout(async () => {
            try {
                await task();
            } catch (error) {
                this.unexpectedError('Unexpected error', error);
            }
        }, delay);
    }

    /** One device must not stop the others: log an error of the plugin instead of ending the child bridge */
    private unexpectedError(message: string, error: unknown) {
        this.error(`${message}, please report this:`, error instanceof Error ? error.message : error);
        this.debug(error instanceof Error ? error.stack : error);
    }

    protected async executeCommands(commands: Command | Array<Command> | undefined, standalone = false): Promise<Action> {
        if (commands === undefined || (Array.isArray(commands) && commands.length === 0)) {
            this.error('No target command for', this.device.label);
            throw new this.platform.api.hap.HapStatusError(this.platform.api.hap.HAPStatus.RESOURCE_DOES_NOT_EXIST);
        } else if (Array.isArray(commands)) {
            for (const c of commands) {
                this.info(c.name + JSON.stringify(c.parameters));
            }
        } else {
            this.info(commands.name + JSON.stringify(commands.parameters));
            commands = [commands];
        }

        const commandName = commands[0].name;
        const localizedName = this.platform.translate(
            commands[0].name + (commands[0].parameters.length > 0 ? '.' + commands[0].parameters[0] : ''),
        );
        /*
        if (!this.isIdle) {
            this.cancelExecution();
        }
        */

        const highPriority = this.device.hasState('io:PriorityLockLevelState') ? true : false;
        const label = this.device.label + ' - ' + localizedName;

        if (this.actionPromise) {
            this.actionPromise.action.addCommands(commands);
        } else {
            this.inFlight++;
            const promise = new Promise<Action>((resolve, reject) => {
                setTimeout(async () => {
                    try {
                        this.executionId = await this.platform.executeAction(label, promise.action, highPriority, standalone);
                        resolve(promise.action);
                    } catch (error: any) {
                        // Execution never started: no terminal event will release the slot.
                        release();
                        this.error(commandName + ' ' + error.message);
                        reject(new this.platform.api.hap.HapStatusError(this.platform.api.hap.HAPStatus.SERVICE_COMMUNICATION_FAILURE));
                    }
                    this.actionPromise = null;
                }, 100);

            }) as Promise<Action> & { action: Action };
            this.actionPromise = promise;
            let settled = false;
            const release = () => {
                if (!settled) {
                    settled = true;
                    this.inFlight = Math.max(0, this.inFlight - 1);
                }
            };
            const action = new Action(this.device.deviceURL, commands);
            // Every setter of a batch may attach its own 'update' listener to the shared action.
            action.setMaxListeners(0);
            promise.action = action;
            action.on('update', (state, event) => {
                if (state === ExecutionState.FAILED) {
                    // Reason sent by the gateway; without one, log the raw event to make the cause visible
                    const reason = event?.failureType ?? event?.failureTypeCode ??
                        (event ? JSON.stringify(event) : 'no reason given by the gateway');
                    this.error(commandName, 'FAILED:', reason);
                } else if (!state) {
                    this.debug(commandName, 'update without state', event ? JSON.stringify(event) : '');
                } else if (state === ExecutionState.COMPLETED) {
                    this.info(commandName, state);
                } else if (state === ExecutionState.TIMED_OUT || state === ExecutionState.NOT_TRANSMITTED) {
                    this.warn(commandName, state);
                } else {
                    this.debug(commandName, state);
                }
                if (Mapper.TERMINAL_STATES.includes(state)) {
                    release();
                }
            });
        }
        return this.actionPromise!;
    }

    /**
     * Show the real state again when a command does not finish (failed, timed out, not sent). The gateway only sends
     * changed states: without this, Apple Home keeps showing the value it asked for. A command replaced by a newer one
     * is ignored.
     */
    protected onNotFinished(action: Action, restore: () => void) {
        this.latestAction = action;
        action.on('update', (state) => {
            if (this.latestAction === action && state !== ExecutionState.COMPLETED && Mapper.TERMINAL_STATES.includes(state)) {
                restore();
            }
        });
    }

    /** Shows the states of the gateway again, also the ones that did not change */
    protected showReportedStates() {
        this.device.states.forEach((state) => this.onStateChanged(state.name, state.value));
    }

    private async delay(duration: number) {
        return new Promise(resolve => setTimeout(resolve, duration));
    }

    protected async requestStatesUpdate(defer?: number) {
        if (defer) {
            await this.delay(defer * 1000);
        }
        await this.platform.clientFor(this.device.deviceURL).refreshDeviceStates(this.device.deviceURL);
    }

    /**
     * Logging methods
     */

    /**
     * Logs what the gateway knows about this device (enabled with `debug: true` in the device specific config):
     * commands with their number of parameters, current states and attached sensors.
     */
    private logDeviceDetails() {
        const commands = (this.device.definition.commands ?? [])
            .map((command) => `${command.commandName}(${command.nparams ?? 0})`)
            .join(', ');
        const states = (this.device.states ?? [])
            .map((state) => `${state.name}=${JSON.stringify(state.value)}`)
            .join(', ');
        this.info(`Device details: ${this.device.definition.uiClass} > ${this.device.definition.widgetName},`,
            `controllable ${this.device.controllableName}, protocol ${this.device.protocol}`);
        this.info(`Commands: ${commands || 'none'}`);
        this.info(`States: ${states || 'none'}`);
        for (const sensor of this.device.sensors ?? []) {
            const sensorStates = (sensor.states ?? []).map((state) => `${state.name}=${JSON.stringify(state.value)}`).join(', ');
            this.info(`Sensor ${sensor.definition.widgetName}: ${sensorStates || 'no states'}`);
        }
    }

    protected debug(...args: unknown[]) {
        if (this.platform.config.debug || this.deviceDebug) {
            this.platform.log.info(`${GREY}[${this.device.label}]`, ...args);
        } else {
            this.platform.log.debug(`[${this.device.label}]`, ...args);
        }
    }

    protected info(...args: unknown[]) {
        this.platform.log.info(`[${this.device.label}]`, ...args);
    }

    protected warn(...args: unknown[]) {
        this.platform.log.warn(`[${this.device.label}]`, ...args);
    }

    protected error(...args: unknown[]) {
        this.platform.log.error(`[${this.device.label}]`, ...args);
    }

    protected registerServices(): Array<Service> {
        if (typeof this.registerMainService === 'function') {
            try {
                return [this.registerMainService()];
            } catch (error: any) {
                this.log.warn(error.message);
            }
        } else {
            this.log.warn(this.device.definition.widgetName + ' not supported.');
        }
        return [];
    }

    protected onStatesChanged(states: Array<State>, init = false) {
        states.forEach((state: State) => {
            if (!init) {
                this.debug(state.name + ' => ' + state.value);
            }
            if (typeof this.onStateChanged === 'function') {
                try {
                    this.onStateChanged(state.name, state.value);
                } catch (error) {
                    // The other states are still shown
                    this.unexpectedError(`Unable to show ${state.name} = ${JSON.stringify(state.value)}`, error);
                }
            }
        });
    }

    get isIdle() {
        // hasExecution() without an ID asks for any execution: a device that has not sent a command yet is idle
        return this.inFlight === 0 && (this.executionId === undefined
            || !this.platform.clientFor(this.device.deviceURL).hasExecution(this.executionId));
    }

    async cancelExecution() {
        if (this.executionId === undefined) {
            // No execution started by this device yet: nothing to cancel
            return;
        }
        await this.platform.clientFor(this.device.deviceURL).cancelExecution(this.executionId);
    }

    /**
     * Abstract methods to be implemented
     */

    /**
     * Build the main device service
     * @return the main service
     */
    protected abstract registerMainService(): Service;

    /**
     * Triggered when device state change
     * @param name State name
     * @param value State value
     */
    protected abstract onStateChanged(name: string, value: any): void;
}
