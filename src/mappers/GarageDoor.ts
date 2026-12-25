import { Characteristics, Services } from '../Platform.js';
import { Characteristic } from 'homebridge';
import { Command, ExecutionState } from '../overkiz/index.js';
import Mapper from '../Mapper.js';
import type { CharacteristicValue } from 'homebridge';
import type { StateValue } from '../overkiz/index.js';
import type { DeviceConfig } from '../Platform.js';

export default class GarageDoor extends Mapper {
    /** ClosureState up to which a door counts as fully open (motors report the end position slightly off) */
    protected static readonly OPEN_TOLERANCE = 3;
    /** Time (ms) without a new position after a finished command until the door counts as stopped */
    protected static settleDelay = 10 * 1000;
    /** The same for a door that does not report its position */
    protected static settleDelayWithoutPosition = 60 * 1000;

    protected expectedStates = ['core:OpenClosedPartialState', 'core:OpenClosedUnknownState', 'core:OpenClosedState'];
    protected currentState: Characteristic | undefined;
    protected targetState: Characteristic | undefined;

    /** Last door state shown while the door was not moving */
    private restingState: CharacteristicValue | undefined;
    private settleTimer: NodeJS.Timeout | null = null;
    /** Target of the command that is still running (not for doors that close by themselves) */
    private runningTarget: { value: CharacteristicValue } | undefined;

    protected cyclic!: boolean;
    protected cycleDuration!: number;

    protected applyConfig(config: DeviceConfig) {
        this.cyclic = config['cyclic'] || false;
        this.cycleDuration = (config['cycleDuration'] || 5) * 1000;
    }

    protected registerMainService() {
        const service = this.registerService(Services.GarageDoorOpener);
        this.currentState = service.getCharacteristic(Characteristics.CurrentDoorState);
        this.targetState = service.getCharacteristic(Characteristics.TargetDoorState);
        this.targetState.onSet(this.setTargetState.bind(this));

        this.cyclic = this.cyclic || this.device.hasCommand('cycle');
        if (this.stateless) {
            this.currentState.updateValue(Characteristics.CurrentDoorState.CLOSED);
            this.targetState.updateValue(Characteristics.TargetDoorState.CLOSED);
        }
        return service;
    }

    protected getTargetCommands(value: CharacteristicValue) {
        if (this.device.hasCommand('cycle')) {
            return new Command('cycle');
        } else {
            return new Command(value ? 'close' : 'open');
        }
    }

    protected async setTargetState(value: CharacteristicValue) {
        if (!this.isMoving) {
            this.restingState = this.currentState?.value ?? undefined;
        }
        this.clearSettleTimer();
        const running = { value };
        this.runningTarget = this.cyclic ? undefined : running;
        const ended = () => {
            if (this.runningTarget === running) {
                this.runningTarget = undefined;
            }
        };
        const action = await this.executeCommands(this.getTargetCommands(value)).catch((error) => {
            ended();
            throw error;
        });
        this.latestAction = action;
        action.on('update', (state) => {
            if ([ExecutionState.COMPLETED, ExecutionState.FAILED, ExecutionState.TIMED_OUT,
                ExecutionState.NOT_TRANSMITTED].includes(state)) {
                ended();
            }
            switch (state) {
                case ExecutionState.IN_PROGRESS:
                    if (value === Characteristics.TargetDoorState.OPEN) {
                        this.currentState?.updateValue(Characteristics.CurrentDoorState.OPENING);
                    } else {
                        this.currentState?.updateValue(Characteristics.CurrentDoorState.CLOSING);
                    }
                    break;
                case ExecutionState.COMPLETED:
                    if (this.stateless) {
                        this.onStateChanged(
                            this.expectedStates[0],
                            value === Characteristics.TargetDoorState.CLOSED ? 'closed' : 'open',
                        );
                        if (this.cyclic) {
                            this.later(() => {
                                this.onStateChanged(this.expectedStates[0], 'closed');
                            }, this.cycleDuration);
                        }
                    } else {
                        // The gateway only sends changed states: if the door already is where it should be (e.g. close
                        // and open again right away), no state follows that would end "Opening" / "Closing"
                        const expected = value === Characteristics.TargetDoorState.CLOSED ? 'closed' : 'open';
                        if (this.latestAction === action && this.reportedState?.value === expected) {
                            this.restoreDoorState();
                        } else if (this.latestAction === action && !this.cyclic) {
                            this.settle();
                        }
                        if (this.cyclic) {
                            this.requestStatesUpdate(60).catch((e) => this.warn(e));
                        }
                    }
                    break;
                case ExecutionState.FAILED:
                case ExecutionState.TIMED_OUT:
                case ExecutionState.NOT_TRANSMITTED:
                    if (this.latestAction === action) {
                        this.restoreDoorState();
                    }
                    break;
            }
        });
    }

    /** Door state last reported by the gateway; 'unknown' (between open and closed) wins, so an open door never looks closed */
    protected get reportedState() {
        const reported = this.device.states.filter((state) => this.expectedStates.includes(state.name)
            && ['open', 'closed', 'partial', 'pedestrian', 'unknown'].includes(String(state.value)));
        return reported.find((state) => state.value === 'unknown') ?? reported.at(-1);
    }

    /**
     * Show the real state again after a command that did not finish. The gateway only sends changed states: a door
     * that did not move would otherwise be shown as "Opening" / "Closing" until its next movement.
     */
    protected restoreDoorState() {
        const reported = this.stateless ? undefined : this.reportedState;
        if (reported) {
            if (reported.value === 'unknown') {
                // Stopped on the way: never show it as closed
                this.currentState?.updateValue(Characteristics.CurrentDoorState.STOPPED);
                this.targetState?.updateValue(Characteristics.TargetDoorState.OPEN);
            }
            this.onStateChanged(reported.name, reported.value);
        } else if (this.restingState !== undefined) {
            // No feedback (RTS): back to what was shown before the command
            this.currentState?.updateValue(this.restingState);
            this.targetState?.updateValue(this.restingState === Characteristics.CurrentDoorState.CLOSED
                ? Characteristics.TargetDoorState.CLOSED : Characteristics.TargetDoorState.OPEN);
        }
    }

    /** Position reported by the gateway (0 = open, 100 = closed), undefined if the door has none */
    private get closure(): number | undefined {
        const value = this.device.states.find((state) => state.name === 'core:ClosureState')?.value;
        return typeof value === 'number' ? value : undefined;
    }

    private clearSettleTimer() {
        if (this.settleTimer !== null) {
            clearTimeout(this.settleTimer);
            this.settleTimer = null;
        }
    }

    private get isMoving() {
        const shown = this.currentState?.value;
        return shown === Characteristics.CurrentDoorState.OPENING || shown === Characteristics.CurrentDoorState.CLOSING;
    }

    /**
     * A door stopped with its remote control: the gateway reports the command as completed and sends no new door
     * state. If the door has not arrived after a while without a new position, show where it is.
     */
    private settle() {
        this.clearSettleTimer();
        this.settleTimer = this.later(() => {
            this.settleTimer = null;
            if (!this.isMoving) {
                return;
            }
            if (this.reportedState?.value !== 'closed' && this.closure !== undefined && this.closure > GarageDoor.OPEN_TOLERANCE) {
                this.currentState?.updateValue(Characteristics.CurrentDoorState.STOPPED);
                this.targetState?.updateValue(Characteristics.TargetDoorState.OPEN);
            } else {
                this.restoreDoorState();
            }
        }, this.closure === undefined ? GarageDoor.settleDelayWithoutPosition : GarageDoor.settleDelay);
        this.settleTimer.unref();
    }

    /** New position: the door still moves (wait again), or a stopped door has been opened with the remote control */
    protected onPositionChanged(closure: StateValue) {
        if (this.settleTimer !== null) {
            this.settle();
        } else if (this.currentState?.value === Characteristics.CurrentDoorState.STOPPED && this.reportedState?.value === 'open'
            && typeof closure === 'number' && closure <= GarageDoor.OPEN_TOLERANCE) {
            this.currentState.updateValue(Characteristics.CurrentDoorState.OPEN);
        }
    }

    protected onStateChanged(name: string, value: StateValue) {
        if (name === 'core:ClosureState') {
            this.onPositionChanged(value);
            return;
        }
        let targetState;
        if (this.expectedStates.includes(name)) {
            const closing = this.runningTarget?.value === Characteristics.TargetDoorState.CLOSED;
            if (this.runningTarget && value !== (closing ? 'closed' : 'open')) {
                // Still the state before this command, e.g. "open" of a door that has just been told to close (Somfy cloud:
                // reported late). The end of the command shows the real state, whatever it is
                return;
            }
            switch (value) {
                case 'open':
                    this.currentState?.updateValue(Characteristics.CurrentDoorState.OPEN);
                    targetState = Characteristics.TargetDoorState.OPEN;
                    break;
                case 'partial':
                    this.currentState?.updateValue(Characteristics.CurrentDoorState.STOPPED);
                    targetState = Characteristics.TargetDoorState.OPEN;
                    break;
                case 'closed':
                    this.currentState?.updateValue(Characteristics.CurrentDoorState.CLOSED);
                    targetState = Characteristics.TargetDoorState.CLOSED;
                    break;
                case 'unknown':
                    break;
            }
        }

        if (this.targetState && targetState !== undefined) {
            this.targetState.updateValue(targetState);
        }
    }
}