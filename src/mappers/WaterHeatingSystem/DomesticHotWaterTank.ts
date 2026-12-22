import { Service } from 'homebridge';
import { Command } from '../../overkiz/index.js';
import WaterHeatingSystem from '../WaterHeatingSystem.js';
import type { CharacteristicValue } from 'homebridge';
import type { StateValue } from '../../overkiz/index.js';

export default class DomesticHotWaterTank extends WaterHeatingSystem {
    protected registerMainService(): Service {
        return this.registerSwitchService('boost');
    }

    protected getOnCommands(value: CharacteristicValue): Command | Array<Command> {
        return new Command('setForceHeating', value ? 'on' : 'off');
    }

    protected onStateChanged(name: string, value: StateValue) {
        switch (name) {
            case 'io:ForceHeatingState':
                this.on?.updateValue(value === 'on');
                break;
        }
    }
}