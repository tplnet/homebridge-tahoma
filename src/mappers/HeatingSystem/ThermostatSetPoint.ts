import { Characteristics } from '../../Platform.js';
import { Command } from '../../overkiz/index.js';
import HeatingSystem from '../HeatingSystem.js';
import type { CharacteristicValue } from 'homebridge';
import type { StateValue } from '../../overkiz/index.js';

export default class ThermostatSetPoint extends HeatingSystem {
    protected TARGET_MODES = [
        Characteristics.TargetHeatingCoolingState.AUTO,
    ];

    protected registerMainService() {
        const service = super.registerMainService();
        this.targetState?.updateValue(Characteristics.TargetHeatingCoolingState.AUTO);
        this.currentState?.updateValue(Characteristics.CurrentHeatingCoolingState.HEAT);
        return service;
    }

    protected getTargetTemperatureCommands(value: CharacteristicValue): Command | Array<Command> {
        return new Command('setHeatingTargetTemperature', value);
    }

    protected onStateChanged(name: string, value: StateValue) {
        switch (name) {
            case 'zwave:SetPointHeatingValueState':
            case 'core:RoomTemperatureState':
                this.onTemperatureUpdate(value);
                break;
            case 'core:HeatingTargetTemperatureState':
                this.targetTemperature?.updateValue(value);
                break;
            default:
                super.onStateChanged(name, value);
                break;
        }
    }
}