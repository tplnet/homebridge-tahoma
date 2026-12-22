import { Characteristics } from '../../Platform.js';
import { Command } from '../../overkiz/index.js';
import HeatingSystem from '../HeatingSystem.js';
import type { CharacteristicValue } from 'homebridge';
import type { StateValue } from '../../overkiz/index.js';

export default class AtlanticPassAPCHeatPump extends HeatingSystem {
    protected MIN_TEMP = 0;
    protected TARGET_MODES = [
        Characteristics.TargetHeatingCoolingState.AUTO,
        Characteristics.TargetHeatingCoolingState.HEAT,
        Characteristics.TargetHeatingCoolingState.COOL,
        Characteristics.TargetHeatingCoolingState.OFF,
    ];

    protected registerMainService() {
        const service = super.registerMainService();
        this.targetTemperature?.setProps({ perms: [this.platform.api.hap.Perms.PAIRED_READ, this.platform.api.hap.Perms.EVENTS] });
        return service;
    }

    protected getTargetStateCommands(value: CharacteristicValue): Command | Array<Command> {
        switch (value) {
            case Characteristics.TargetHeatingCoolingState.AUTO:
                return new Command('setPassAPCOperatingMode', 'heating');

            case Characteristics.TargetHeatingCoolingState.HEAT:
                return new Command('setPassAPCOperatingMode', 'heating');

            case Characteristics.TargetHeatingCoolingState.COOL:
                return new Command('setPassAPCOperatingMode', 'cooling');

            default:
            case Characteristics.TargetHeatingCoolingState.OFF:
                return new Command('setPassAPCOperatingMode', 'stop');
        }
    }


    protected getTargetTemperatureCommands(): Command | Array<Command> {
        return [];
    }

    protected onStateChanged(name: string, value: StateValue) {
        switch (name) {
            case 'io:PassAPCOperatingModeState':
                this.postpone(this.computeStates);
                break;
            default:
                super.onStateChanged(name, value);
                break;
        }
    }

    protected computeStates() {
        let targetState;
        switch (this.device.get('io:PassAPCOperatingModeState')) {
            case 'heating':
                targetState = Characteristics.TargetHeatingCoolingState.HEAT;
                this.currentState?.updateValue(Characteristics.CurrentHeatingCoolingState.HEAT);
                break;
            case 'cooling':
                targetState = Characteristics.TargetHeatingCoolingState.COOL;
                this.currentState?.updateValue(Characteristics.CurrentHeatingCoolingState.COOL);
                break;
            case 'stop':
                targetState = Characteristics.TargetHeatingCoolingState.OFF;
                this.currentState?.updateValue(Characteristics.CurrentHeatingCoolingState.OFF);
                break;
        }


        if (this.targetState !== undefined && targetState !== undefined && targetState !== null && this.isIdle) {
            this.targetState.updateValue(targetState);
        }
    }
}
