import { Characteristics, Services } from '../Platform.js';
import { Characteristic } from 'homebridge';
import { Command, ExecutionState } from '../overkiz/index.js';
import Mapper from '../Mapper.js';
import type { CharacteristicValue } from 'homebridge';
import type { Action, StateValue } from '../overkiz/index.js';
import type { DeviceConfig } from '../Platform.js';

export default class GarageDoor extends Mapper {
    protected expectedStates = ['core:OpenClosedPartialState', 'core:OpenClosedUnknownState', 'core:OpenClosedState'];
    protected currentState: Characteristic | undefined;
    protected targetState: Characteristic | undefined;

    /** Latest command sent: a command replaced by a newer one no longer changes what is shown */
    protected latestAction: Action | undefined;
    /** Last door state shown while the door was not moving */
    private restingState: CharacteristicValue | undefined;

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
        const shown = this.currentState?.value;
        if (shown !== Characteristics.CurrentDoorState.OPENING && shown !== Characteristics.CurrentDoorState.CLOSING) {
            this.restingState = shown ?? undefined;
        }
        const action = await this.executeCommands(this.getTargetCommands(value));
        this.latestAction = action;
        action.on('update', (state) => {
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
                            setTimeout(() => {
                                this.onStateChanged(this.expectedStates[0], 'closed');
                            }, this.cycleDuration);
                        }
                    } else {
                        // The gateway only sends changed states: if the door already is where it should be (e.g. close
                        // and open again right away), no state follows that would end "Opening" / "Closing"
                        const expected = value === Characteristics.TargetDoorState.CLOSED ? 'closed' : 'open';
                        if (this.latestAction === action && this.reportedState?.value === expected) {
                            this.restoreDoorState();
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

    protected onStateChanged(name: string, value: StateValue) {
        let targetState;
        if (this.expectedStates.includes(name)) {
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