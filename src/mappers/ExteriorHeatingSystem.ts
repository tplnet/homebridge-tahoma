import { Command } from '../overkiz/index.js';
import HeatingSystem from './HeatingSystem.js';
import type { CharacteristicValue } from 'homebridge';
import type { StateValue } from '../overkiz/index.js';

export default class ExteriorHeatingSystem extends HeatingSystem {
    protected registerMainService() {
        return this.registerSwitchService();
    }

    protected getOnCommands(value: CharacteristicValue): Command | Array<Command> {
        return new Command(value ? 'on' : 'off');
    }

    protected onStateChanged(name: string, value: StateValue) {
        switch (name) {
            case 'core:OnOffState':
                this.on?.updateValue(value === 'on');
                break;
        }
    }
}