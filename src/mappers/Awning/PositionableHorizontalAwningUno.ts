import Awning from '../Awning.js';
import type { StateValue } from '../../overkiz/index.js';
export default class PositionableHorizontalAwningUno extends Awning {
    protected onStateChanged(name: string, value: StateValue) {
        switch(name) {
            case 'core:TargetClosureState':
                if(this.isIdle) {
                    this.targetPosition?.updateValue(this.reversedValue(value));
                }
                this.updateCurrentPosition(this.reversedValue(value));
                break;
        }
    }
}