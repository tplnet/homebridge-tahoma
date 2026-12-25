import { Characteristics, Services } from '../Platform.js';
import { Characteristic, Service } from 'homebridge';
import { Command, ExecutionState } from '../overkiz/index.js';
import Mapper from '../Mapper.js';
import { MyPositionCharacteristic } from '../CustomCharacteristics.js';
import { TravelTime } from './travelTime.js';
import type { CharacteristicValue } from 'homebridge';
import type { Action, State, StateValue } from '../overkiz/index.js';
import type { DeviceConfig } from '../Platform.js';

export default class RollerShutter extends Mapper {
    // Maximum difference (in %) between reported and target position that is still shown as the target
    protected static readonly POSITION_TOLERANCE = 3;
    protected expectedStates = ['core:ClosureState', 'core:TargetClosureState'];
    protected windowService: Service | undefined;

    protected currentPosition: Characteristic | undefined;
    protected targetPosition: Characteristic | undefined;
    protected positionState: Characteristic | undefined;
    protected obstructionDetected: Characteristic | undefined;
    protected my: Characteristic | undefined;

    protected reverse!: boolean;
    protected initPosition!: number;
    protected defaultPosition!: number;
    protected blindsOnRollerShutter!: boolean;
    protected movementDuration!: number;
    protected offsetMovementDuration!: number;
    /** true, false or a time slot "HH:MM-HH:MM" */
    protected lowSpeed!: boolean | string;
    protected lowSpeedSupported = false;

    /** Last position requested in Apple Home, until the device is moved in another way */
    protected requestedPosition: number | undefined;
    /** Number of the latest movement requested, and the one that has not started yet */
    private movements = 0;
    private notStartedMovement: number | undefined;
    /** The gateway has reported that the device stands still since the last command */
    private stopped = false;
    /** The last command did not finish and the gateway has not reported a new target since: the target follows the position */
    protected targetLost = false;

    protected cancelTimeout: NodeJS.Timeout | null = null;

    /** Position by time, only for devices without feedback and with movementDuration */
    private travel: TravelTime | undefined;
    private travelTimer: NodeJS.Timeout | null = null;
    /** Latest timed movement: events of a command it has replaced are ignored */
    private timedMovement = 0;

    protected applyConfig(config: DeviceConfig) {
        this.defaultPosition = config['defaultPosition'] || 0;
        this.initPosition = config['initPosition'] !== undefined ? config['initPosition'] : (config['defaultPosition'] || 50);
        this.reverse = config['reverse'] || false;
        this.movementDuration = config['movementDuration'] || 0;
        this.offsetMovementDuration = config['offsetMovementDuration'] || 0;
        this.blindsOnRollerShutter = config['blindsOnRollerShutter'] || false;
        this.lowSpeed = config['lowSpeed'] || false;
        // Low speed works with every roller shutter that offers the command, whatever its widget
        this.lowSpeedSupported = !this.stateless && this.device.hasCommand('setClosureAndLinearSpeed');
        if (this.lowSpeed && !this.lowSpeedSupported) {
            this.warn('lowSpeed is set, but the device offers no low speed (command setClosureAndLinearSpeed) – it moves at normal speed');
        }
    }

    protected registerMainService() {
        const service = this.registerService(Services.WindowCovering);
        service.addOptionalCharacteristic(MyPositionCharacteristic);
        this.currentPosition = service.getCharacteristic(Characteristics.CurrentPosition);
        this.targetPosition = service.getCharacteristic(Characteristics.TargetPosition);
        this.positionState = service.getCharacteristic(Characteristics.PositionState);
        if (this.stateless) {
            //this.currentPosition.updateValue(this.initPosition);
            //this.targetPosition.updateValue(this.initPosition);
            if (this.device.hasCommand('my')) {
                this.my = service.getCharacteristic(MyPositionCharacteristic);
                this.my.onSet(this.setMyPosition.bind(this));
            }
        } else {
            this.obstructionDetected = service.getCharacteristic(Characteristics.ObstructionDetected);
        }
        if (service.testCharacteristic(Characteristics.On)) {
            this.my = service.getCharacteristic(Characteristics.On);
            service.removeCharacteristic(this.my);
        }
        this.positionState.updateValue(Characteristics.PositionState.STOPPED);
        const byTime = this.stateless && this.movementDuration > 0 && !this.defaultPosition;
        this.targetPosition.onSet(this.debounce<number>(byTime ? this.moveByTime : this.setTargetPosition, [0, 100]));
        return service;
    }

    /**
    * Triggered when Homekit try to modify the Characteristic.TargetPosition
    * HomeKit '0' (Close) => 0% Deployment
    * HomeKit '100' (Open) => 100% Deployment
    **/
    protected getTargetCommands(value: number): Command | Command[] {
        if (this.stateless) {
            if (value === 100) {
                return new Command(this.reverse ? 'close' : 'open');
            } else if (value === 0) {
                return new Command(this.reverse ? 'open' : 'close');
            } else {
                if (this.movementDuration > 0) {
                    const delta = value - Number(this.currentPosition!.value);
                    if (this.reverse) {
                        return new Command(delta > 0 ? 'close' : 'open');
                    } else {
                        return new Command(delta > 0 ? 'open' : 'close');
                    }
                } else {
                    return new Command('my');
                }
            }
        } else if (this.lowSpeedSupported && this.isLowSpeed) {
            return new Command('setClosureAndLinearSpeed', [this.reversedValue(value), 'lowspeed']);
        } else {
            return new Command('setClosure', this.reversedValue(value));
        }
    }

    /** Whether low speed applies now: `true`, or a time slot "HH:MM-HH:MM" (local time, may wrap around midnight) */
    protected get isLowSpeed() {
        if (this.lowSpeed === true) {
            return true;
        } else if (typeof this.lowSpeed === 'string') {
            const parts = this.lowSpeed.split(new RegExp('[-:]')).map((part) => parseInt(part));
            const date = new Date();
            const now = date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60;
            const start = parts[0] * 60 + parts[1];
            const end = parts[2] * 60 + parts[3];
            if (end < start) {
                return now > start || now < end;
            } else {
                return now > start && now < end;
            }
        } else {
            return false;
        }
    }

    /**
    * Triggered when Homekit try to modify the Characteristic.TargetPosition
    * HomeKit '0' (Close) => 100% Closure
    * HomeKit '100' (Open) => 0% Closure
    **/
    async setTargetPosition(value: number) {
        this.requestedPosition = value;
        this.targetLost = false;
        this.stopped = false;
        if (this.cancelTimeout !== null) {
            clearTimeout(this.cancelTimeout);
        }
        const standalone = this.stateless && this.movementDuration > 0 && value !== 100 && value !== 0;
        const movement = ++this.movements;
        this.notStartedMovement = movement;
        const started = () => {
            if (this.notStartedMovement === movement) {
                this.notStartedMovement = undefined;
            }
        };
        const action = await this.executeCommands(this.getTargetCommands(value), standalone).catch((error) => {
            started();
            throw error;
        });
        action.on('update', (state, data) => {
            if (![ExecutionState.INITIALIZED, ExecutionState.NOT_TRANSMITTED, ExecutionState.TRANSMITTED].includes(state)) {
                started();
            }
            const positionState = (value === 100 || value > ((this.currentPosition?.value as number) || 0)) ?
                Characteristics.PositionState.INCREASING :
                Characteristics.PositionState.DECREASING;
            switch (state) {
                case ExecutionState.IN_PROGRESS:
                    if (standalone) {
                        const delta = value - Number(this.currentPosition!.value);
                        const duration = this.offsetMovementDuration * 1000
                            + Math.round(this.movementDuration * Math.abs(delta) * 1000 / 100);
                        this.info('Will stop movement in ' + duration + ' millisec');
                        this.cancelTimeout = setTimeout(() => {
                            this.cancelTimeout = null;
                            if (this.isIdle) {
                                // failure already logged by executeCommands
                                this.executeCommands(new Command('stop'), true).catch(() => undefined);
                            } else {
                                this.cancelExecution().catch(this.error.bind(this));
                            }
                        }, duration);
                    }
                    this.positionState?.updateValue(positionState);
                    break;
                case ExecutionState.COMPLETED:
                    this.positionState?.updateValue(Characteristics.PositionState.STOPPED);
                    if (this.stopped) {
                        this.settleTarget();
                    }
                    if (this.stateless) {
                        if (this.defaultPosition) {
                            this.currentPosition?.updateValue(this.defaultPosition);
                            this.targetPosition?.updateValue(this.defaultPosition);
                        } else {
                            this.currentPosition?.updateValue(value);
                        }
                    } else {
                        this.obstructionDetected?.updateValue(false);
                    }
                    if (this.blindsOnRollerShutter && value > 0 && value < 98 && this.latestAction === action) {
                        // Open the slats: 2 % back. Failure already logged by executeCommands
                        this.executeCommands(new Command('setClosure', this.reversedValue(value + 2))).catch(() => undefined);
                    }
                    break;
                case ExecutionState.FAILED:
                    if (this.stateless && data.failureType === 'CMDCANCELLED' && this.movementDuration > 0) {
                        if (this.defaultPosition) {
                            this.currentPosition?.updateValue(this.defaultPosition);
                            this.targetPosition?.updateValue(this.defaultPosition);
                        } else {
                            this.currentPosition?.updateValue(value);
                        }
                    }
                    this.obstructionDetected?.updateValue(data.failureType === 'WHILEEXEC_BLOCKED_BY_HAZARD');
                    break;
            }
        });
        this.onNotFinished(action, () => {
            started();
            this.positionState?.updateValue(Characteristics.PositionState.STOPPED);
            this.restoreTargetPosition(action);
        });
        return action;
    }

    /**
    * Set My position
    **/
    async setMyPosition(value: CharacteristicValue) {
        if (!value) {
            return;
        }
        const stopped = this.travel?.isMoving ? this.freezeTravel() : undefined;
        const action = await this.executeCommands(new Command('my'));
        if (stopped !== undefined) {
            // "my" stops a moving motor: it stays where it is, it does not go to its "my" position
            this.my?.updateValue(0);
            return;
        }
        action.on('update', (state, data) => {
            switch (state) {
                case ExecutionState.COMPLETED:
                    this.my?.updateValue(0);
                    if (this.stateless) {
                        if (this.defaultPosition) {
                            this.currentPosition?.updateValue(this.defaultPosition);
                            this.targetPosition?.updateValue(this.defaultPosition);
                        } else {
                            this.currentPosition?.updateValue(50);
                            this.targetPosition?.updateValue(50);
                        }
                    }
                    break;
                case ExecutionState.FAILED:
                    this.my?.updateValue(0);
                    this.obstructionDetected?.updateValue(data.failureType === 'WHILEEXEC_BLOCKED_BY_HAZARD');
                    if (!this.device.hasState('core:TargetClosureState') && this.currentPosition) {
                        this.targetPosition?.updateValue(this.currentPosition.value);
                    }
                    break;
            }
        });
    }

    /**
     * Device without feedback, position worked out from the running time. The movement starts when the gateway reports
     * the command as started and ends after the calculated time: when an RTS command is reported as completed says
     * nothing about the motor.
     */
    private async moveByTime(value: number) {
        // getTargetCommands chooses the direction from the current position: show where the motor is right now
        const travelling = this.travel?.position();
        if (travelling !== undefined) {
            this.currentPosition?.updateValue(Math.round(travelling));
        }
        const intermediate = value !== 0 && value !== 100;
        if (intermediate && value === this.currentPosition?.value) {
            // Already there. Never send "stop" to a motor that is not moving: with RTS that is the "my" button
            if (travelling !== undefined) {
                this.freezeTravel();
                await this.executeCommands(new Command('stop'), true);
            }
            return;
        }
        const movement = ++this.timedMovement;
        this.clearCancelTimeout();
        let started = false;
        const notStarted = () => {
            if (this.travel?.isMoving) {
                // The movement before is still running: on to its target
                this.targetPosition?.updateValue(this.travel.target);
                this.startTravel(this.travel.target);
            } else if (this.currentPosition) {
                this.targetPosition?.updateValue(this.currentPosition.value);
            }
        };
        let action: Action;
        try {
            action = await this.executeCommands(this.getTargetCommands(value), intermediate);
        } catch (error) {
            if (movement === this.timedMovement) {
                notStarted();
            }
            throw error;
        }
        action.on('update', (state) => {
            if (movement !== this.timedMovement || started) {
                return; // replaced by a newer command, or the time decides from here on
            }
            switch (state) {
                case ExecutionState.IN_PROGRESS:
                case ExecutionState.COMPLETED:
                    started = true;
                    this.startTravel(value);
                    break;
                case ExecutionState.FAILED:
                case ExecutionState.TIMED_OUT:
                case ExecutionState.NOT_TRANSMITTED:
                    notStarted();
                    break;
            }
        });
    }

    private startTravel(value: number) {
        const from = this.travel?.position() ?? Number(this.currentPosition?.value ?? 0);
        this.travel ??= new TravelTime(this.movementDuration * 1000, this.offsetMovementDuration * 1000);
        const duration = this.travel.start(from, value);
        this.positionState?.updateValue(value > from ? Characteristics.PositionState.INCREASING : Characteristics.PositionState.DECREASING);
        if (this.travelTimer === null) {
            this.travelTimer = setInterval(() => this.currentPosition?.updateValue(Math.round(this.travel?.position() ?? value)), 1000);
            this.travelTimer.unref();
        }
        this.clearCancelTimeout();
        this.cancelTimeout = this.later(() => {
            this.cancelTimeout = null;
            this.freezeTravel();
            if (value !== 0 && value !== 100) {
                // Fully open / closed: the motor stops by itself. Failure already logged by executeCommands
                if (this.isIdle) {
                    this.executeCommands(new Command('stop'), true).catch(() => undefined);
                } else {
                    this.cancelExecution().catch(this.error.bind(this));
                }
            }
        }, duration);
    }

    /** The motor stops now: show where it is, as position and as target */
    private freezeTravel() {
        const position = Math.round(this.travel?.position() ?? Number(this.currentPosition?.value ?? 0));
        this.travel?.stop();
        this.timedMovement++;
        this.clearCancelTimeout();
        if (this.travelTimer !== null) {
            clearInterval(this.travelTimer);
            this.travelTimer = null;
        }
        this.currentPosition?.updateValue(position);
        this.targetPosition?.updateValue(position);
        this.positionState?.updateValue(Characteristics.PositionState.STOPPED);
        return position;
    }

    private clearCancelTimeout() {
        if (this.cancelTimeout !== null) {
            clearTimeout(this.cancelTimeout);
            this.cancelTimeout = null;
        }
    }

    protected reversedValue(value: number) {
        return this.reverse ? value : (100 - value);
    }

    /**
     * After a movement that did not finish: the device stays where it is, so that is the target as well. Repeated for
     * states that arrived together with the failure (Device.updateStates passes them on after 100 ms).
     */
    private restoreTargetPosition(action: Action) {
        const restore = () => {
            if (this.latestAction === action && this.currentPosition) {
                this.targetLost = !this.stateless;
                this.targetPosition?.updateValue(this.currentPosition.value);
            }
        };
        restore();
        if (!this.stateless) {
            this.later(restore, 300).unref();
        }
    }

    protected onStatesChanged(states: Array<State>, init = false) {
        super.onStatesChanged(states, init);
        const moving = states.find((state) => state.name === 'core:MovingState');
        if (!init && moving) {
            this.stopped = moving.value === false;
            if (this.stopped) {
                this.settleTarget();
            }
        }
    }

    /**
     * The device stands still, but not where it should (some motors run past a new target in the same direction, although
     * the gateway accepts it): where it is, is the target as well. Otherwise Apple Home shows "Opening" / "Closing" until the
     * next movement. Only when the gateway says that it stopped, not when no feedback arrives after a command. A little
     * later, because position and end of the command may follow.
     */
    private settleTarget() {
        this.later(() => {
            if (this.stopped && this.isIdle && !this.hasPendingRequest && this.currentPosition
                && this.currentPosition.value !== this.targetPosition?.value) {
                this.debug(`Stopped at ${this.currentPosition.value}% instead of ${this.targetPosition?.value}%`);
                this.targetLost = true;
                this.targetPosition?.updateValue(this.currentPosition.value);
            }
        }, 300).unref();
    }

    /**
     * The gateway reports a new target position. While a newer request waits or has not started yet, it still belongs to
     * the movement before (Somfy cloud: reported up to 5 seconds late): showing it would move the slider back, and the
     * Homebridge UI then even sends the old position again.
     */
    protected updateTargetPosition(position: number) {
        if (this.hasPendingRequest || this.notStartedMovement !== undefined) {
            if (position !== this.targetPosition?.value) {
                this.debug(`Reported target ${position}% belongs to the movement before, not shown`);
            }
            return;
        }
        this.targetLost = false;
        this.targetPosition?.updateValue(position);
    }

    /**
     * Show a reported position. Somfy motors often report the end position slightly off (e.g. 98 % closed
     * instead of 100 %): Apple Home would then show "Closing…" forever because current and target position
     * never match. A position within POSITION_TOLERANCE of the target is therefore shown as the target.
     */
    protected updateCurrentPosition(position: number) {
        if (this.targetLost) {
            this.updateIdlePosition(position);
            return;
        }
        const target = Number(this.targetPosition?.value);
        if (!Number.isNaN(target) && position !== target && Math.abs(position - target) <= RollerShutter.POSITION_TOLERANCE) {
            this.debug(`Reported position ${position}% shown as target ${target}% (within ${RollerShutter.POSITION_TOLERANCE}%)`);
            position = target;
        }
        this.currentPosition?.updateValue(position);
    }

    /**
     * Show the position of a device that does not report its target position, while no command of its own is running.
     * The target follows the position as shown, not as reported: otherwise a shutter closed to 99 % is closed with a
     * target of 1 % and never shows as closed. Close to the position requested in Apple Home it is shown as requested;
     * otherwise (e.g. remote control) an end position reported slightly off counts as fully open / closed.
     */
    protected updateIdlePosition(position: number) {
        const tolerance = RollerShutter.POSITION_TOLERANCE;
        if (this.requestedPosition !== undefined && Math.abs(position - this.requestedPosition) <= tolerance) {
            position = this.requestedPosition;
        } else {
            this.requestedPosition = undefined; // moved in another way since then
            position = position <= tolerance ? 0 : position >= 100 - tolerance ? 100 : position;
        }
        this.targetPosition?.updateValue(position);
        this.currentPosition?.updateValue(position);
    }

    protected onStateChanged(name: string, value: StateValue) {
        switch (name) {
            case 'core:ClosureState':
                if (!this.device.hasState('core:TargetClosureState') && this.isIdle) {
                    this.updateIdlePosition(this.reversedValue(value));
                } else {
                    this.updateCurrentPosition(this.reversedValue(value));
                }
                break;
            case 'core:TargetClosureState':
                this.updateTargetPosition(this.reversedValue(value));
                if (!this.device.hasState('core:ClosureState')) {
                    this.updateCurrentPosition(this.reversedValue(value));
                }
                break;
        }
    }
}