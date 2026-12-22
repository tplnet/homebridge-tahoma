import { Command } from '../../overkiz/index.js';
import HeatingSystem from '../HeatingSystem.js';
import type { CharacteristicValue } from 'homebridge';
import type { StateValue } from '../../overkiz/index.js';

export default class AtlanticPassAPCBoiler extends HeatingSystem {
    protected registerMainService() {
        return this.registerSwitchService();
    }

    protected getOnCommands(value: CharacteristicValue): Command | Array<Command> {
        return new Command('setPassAPCOperatingMode', value ? 'heating' : 'stop');
    }

    protected onStateChanged(name: string, value: StateValue) {
        switch (name) {
            case 'io:PassAPCOperatingModeState':
                switch (value) {
                    case 'stop':
                        this.on?.updateValue(false);
                        break;
                    case 'heating':
                    case 'drying':
                    case 'cooling':
                        this.on?.updateValue(true);
                        break;
                }
                break;
            default:
                super.onStateChanged(name, value);
                break;
        }
    }
}