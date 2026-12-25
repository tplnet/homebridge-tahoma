import { Characteristics } from '../Platform.js';
import { Characteristic } from 'homebridge';
import type { CharacteristicValue } from 'homebridge';
import { Command, ExecutionState } from '../overkiz/index.js';
import RollerShutter from './RollerShutter.js';
import type { Action, StateValue } from '../overkiz/index.js';
import type { DeviceConfig } from '../Platform.js';

export default class VenetianBlind extends RollerShutter {
    protected currentAngle: Characteristic | undefined;
    protected targetAngle: Characteristic | undefined;

    protected blindMode!: boolean;

    /** Position and slat angle set in Apple Home that have not been sent yet */
    private requested: { position?: number; angle?: number } = {};
    private requestTimer: NodeJS.Timeout | null = null;
    private requestDone: Array<{ resolve: () => void; reject: (error: unknown) => void }> = [];

    protected applyConfig(config: DeviceConfig) {
        super.applyConfig(config);
        this.blindMode = config['blindMode'] || false;
    }

    protected registerMainService() {
        const service = super.registerMainService();

        if (!this.stateless) {
            this.currentAngle = service?.getCharacteristic(Characteristics.CurrentHorizontalTiltAngle);
            this.targetAngle = service?.getCharacteristic(Characteristics.TargetHorizontalTiltAngle);
            this.targetAngle?.setProps({ minStep: 10 });
            if (!this.blindMode) {
                this.targetPosition?.onSet(async (value: CharacteristicValue) => {
                    const sent = this.requestTarget({ position: value as number });
                    if (value === 0 || value === 100) {
                        await sent; // Apple Home shows an error if the command cannot be sent
                    } else {
                        sent.catch(() => undefined); // failure already logged by executeCommands
                    }
                });
                this.targetAngle?.onSet((value: CharacteristicValue) => {
                    this.requestTarget({ angle: value as number }).catch(() => undefined); // failure already logged by executeCommands
                });
            }

            if (this.blindMode && this.currentAngle) {
                service?.removeCharacteristic(this.currentAngle);
            }
            if (this.blindMode && this.targetAngle) {
                service?.removeCharacteristic(this.targetAngle);
            }
        }
        return service;
    }

    protected get hasPendingRequest() {
        return this.requestTimer !== null || super.hasPendingRequest;
    }

    /**
     * A scene sets position and slat angle one right after the other. Collect both and send them as one action: some
     * motors stop when a second command follows while they start to move. Fully open / closed is sent after a short
     * wait only, everything else after the usual delay for sliders.
     */
    private requestTarget(target: { position?: number; angle?: number }): Promise<void> {
        Object.assign(this.requested, target);
        if (this.requestTimer !== null) {
            clearTimeout(this.requestTimer);
        }
        const { position } = this.requested;
        this.requestTimer = setTimeout(() => {
            this.requestTimer = null;
            const done = this.requestDone;
            this.requestDone = [];
            this.sendRequested().then(
                () => done.forEach(({ resolve }) => resolve()),
                (error) => done.forEach(({ reject }) => reject(error)),
            );
        }, position === 0 || position === 100 ? 100 : 500);
        return new Promise((resolve, reject) => this.requestDone.push({ resolve, reject }));
    }

    private async sendRequested() {
        const { position, angle } = this.requested;
        this.requested = {};
        if (position === undefined) {
            if (angle !== undefined) {
                await this.setTargetAnglePosition(angle);
            }
            return;
        }
        // The command for the position includes the slat angle (targetAngle already has the new value)
        const action = await this.setTargetPosition(position);
        if (angle !== undefined) {
            this.restoreAngleOnFailure(action);
        }
    }

    protected orientationToAngle(value: number) {
        return Math.round((value * 1.8) - 90);
    }

    protected angleToOrientation(value: number) {
        return Math.round((value + 90) / 1.8);
    }

    protected getTargetCommands(value: number): Command | Command[] {
        if (this.stateless) {
            // Without feedback (RTS): open / close / my like a roller shutter, including "reverse"
            return super.getTargetCommands(value);
        } else if (this.blindMode) {
            if (value === 100) {
                return new Command('open');
            } else if (this.device.hasCommand('setClosureAndOrientation')) {
                return new Command('setClosureAndOrientation', [100, this.reversedValue(value)]);
            } else {
                return [
                    new Command('setClosure', 100),
                    new Command('setOrientation', this.reversedValue(value)),
                ];
            }
        } else if (this.device.hasCommand('setClosureAndOrientation')) {
            return new Command('setClosureAndOrientation', [
                this.reversedValue(value),
                this.angleToOrientation(this.targetAngle?.value as number),
            ]);
        } else {
            const commands = [
                new Command('setClosure', this.reversedValue(value)),
            ];
            if (this.device.hasCommand('setOrientation')) {
                commands.push(new Command('setOrientation', this.angleToOrientation(this.targetAngle?.value as number)));
            }
            return commands;
        }
    }

    protected getTargetAngleCommands(value: number) {
        if (this.stateless) {
            return [];
        } else if (this.device.hasCommand('setClosureAndOrientation')) {
            return new Command('setClosureAndOrientation', [
                this.reversedValue(this.targetPosition?.value as number),
                this.angleToOrientation(value),
            ]);
        } else {
            const commands = [
                new Command('setClosure', this.reversedValue(this.targetPosition?.value as number)),
            ];
            if (this.device.hasCommand('setOrientation')) {
                commands.push(new Command('setOrientation', this.angleToOrientation(value)));
            }
            return commands;
        }
    }

    async setTargetAnglePosition(value: number) {
        const action = await this.executeCommands(this.getTargetAngleCommands(value));
        this.restoreAngleOnFailure(action);
    }

    private restoreAngleOnFailure(action: Action) {
        action.on('update', (state) => {
            switch (state) {
                case ExecutionState.FAILED:
                case ExecutionState.TIMED_OUT:
                case ExecutionState.NOT_TRANSMITTED:
                    if (this.currentAngle) {
                        this.targetAngle?.updateValue(this.currentAngle.value);
                    }
                    break;
            }
        });
    }

    protected onStateChanged(name: string, value: StateValue) {
        if (this.blindMode) {
            switch (name) {
                case 'core:OpenClosedState':
                case 'core:SlateOrientationState':
                    if (this.device.get('core:OpenClosedState') === 'closed') {
                        const position = this.reversedValue(this.device.get('core:SlateOrientationState'));
                        const target = Number(this.targetPosition?.value);
                        if (Number.isInteger(position)) {
                            this.currentPosition?.updateValue(position);
                            if (this.isIdle || Math.round(position / 5) === Math.round(target / 5)) {
                                this.targetPosition?.updateValue(position);
                            }
                        }
                    } else {
                        this.currentPosition?.updateValue(100);
                        if (this.isIdle) {
                            this.targetPosition?.updateValue(100);
                        }
                    }
                    break;
                default: break;
            }
        } else {
            super.onStateChanged(name, value);

            switch (name) {
                case 'core:SlateOrientationState':
                    this.currentAngle?.updateValue(this.orientationToAngle(value));
                    if (this.isIdle) {
                        this.targetAngle?.updateValue(this.orientationToAngle(value));
                    }
                    break;
                default: break;
            }
        }
    }
}
