import { Command } from '../overkiz/index.js';
import HeatingSystem from './HeatingSystem.js';
import type { CharacteristicValue } from 'homebridge';

export default class ExteriorHeatingSystem extends HeatingSystem {
    protected registerMainService() {
        return this.registerSwitchService();
    }

    protected getOnCommands(value: CharacteristicValue): Command | Array<Command> {
        return new Command(value ? 'on' : 'off');
    }
}