import { Command } from '../overkiz/index.js';
import VenetianBlind from './VenetianBlind.js';
import type { StateValue } from '../overkiz/index.js';

export default class AdjustableSlatsRollerShutter extends VenetianBlind {

    protected getTargetCommands(value: number) {
        if(this.blindMode) {
            if(value === 100) {
                return new Command('setClosure', 0);
            } else {
                return new Command('setClosureOrOrientation', [100, this.reversedValue(value)]);
            }
        } else {
            return new Command('setClosureOrOrientation', [
                this.reversedValue(value),
                this.angleToOrientation(this.targetAngle?.value as number),
            ]);
        }
    }

    protected getTargetAngleCommands(value: number) {
        return new Command('setClosureOrOrientation', [
            this.reversedValue(this.targetPosition?.value as number),
            this.angleToOrientation(value),
        ]);
    }

    protected onStateChanged(name: string, value: StateValue) {
        super.onStateChanged(name, value);

        switch(name) {
            case 'core:ClosureOrRockerPositionState':
                if (!this.device.hasState('core:TargetClosureState')) {
                    this.updateIdlePosition(this.reversedValue(value));
                } else {
                    this.updateCurrentPosition(this.reversedValue(value));
                }
                break;
            default: break;
        }
    }
}