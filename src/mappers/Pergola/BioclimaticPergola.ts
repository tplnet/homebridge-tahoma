import { Command } from '../../overkiz/index.js';
import Pergola from '../Pergola.js';
import type { StateValue } from '../../overkiz/index.js';

export default class BioclimaticPergola extends Pergola {
    protected getTargetCommands(value: number) {
        return new Command('setOrientation', this.reversedValue(value));
    }

    protected onStateChanged(name: string, value: StateValue) {
        switch(name) {
            case 'core:SlatsOrientationState':
                this.updateCurrentPosition(this.reversedValue(value));
                if(this.isIdle) {
                    this.targetPosition?.updateValue(this.reversedValue(value));
                }
                break;
            default: break;
        }
    }
}