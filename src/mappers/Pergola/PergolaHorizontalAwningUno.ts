import Pergola from '../Pergola.js';
import type { StateValue } from '../../overkiz/index.js';

export default class PergolaHorizontalAwningUno extends Pergola {
    protected onStateChanged(name: string, value: StateValue) {
        // Fix (https://github.com/dubocr/homebridge-tahoma/issues/305)
        value = 100 - value;
        switch (name) {
            case 'core:ClosureState':
                if (!this.device.hasState('core:TargetClosureState') && this.isIdle) {
                    this.updateIdlePosition(this.reversedValue(value));
                } else {
                    this.updateCurrentPosition(this.reversedValue(value));
                }
                break;
            case 'core:TargetClosureState':
                this.targetPosition?.updateValue(this.reversedValue(value));
                if (!this.device.hasState('core:ClosureState')) {
                    this.updateCurrentPosition(this.reversedValue(value));
                }
                break;
        }
    }
}