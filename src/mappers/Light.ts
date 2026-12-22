import { Characteristics, Services } from '../Platform.js';
import { Characteristic } from 'homebridge';
import { Command, ExecutionState } from '../overkiz/index.js';
import Mapper from '../Mapper.js';
import type { CharacteristicValue } from 'homebridge';
import type { StateValue } from '../overkiz/index.js';

export default class Light extends Mapper {
    protected on: Characteristic | undefined;
    protected hue: Characteristic | undefined;
    protected brightness: Characteristic | undefined;
    protected saturation: Characteristic | undefined;

    protected registerMainService() {
        const service = this.registerService(this.device.hasCommand('setIntensity') ? Services.Lightbulb : Services.Switch);
        this.on = service.getCharacteristic(Characteristics.On);

        this.on.onSet(this.setOn.bind(this));

        if (this.device.hasCommand('setIntensity')) {
            this.brightness = service.getCharacteristic(Characteristics.Brightness);
            this.brightness.onSet(this.setBrightness.bind(this));

            if (this.device.hasCommand('setHueAndSaturation')) {
                this.hue = service.getCharacteristic(Characteristics.Hue);
                this.saturation = service.getCharacteristic(Characteristics.Saturation);
                this.saturation.onSet(this.setSaturation.bind(this));
            }
        }
        return service;
    }

    protected getOnOffCommands(value: CharacteristicValue): Command | Array<Command> {
        return new Command(value ? 'on' : 'off');
    }

    protected async setOn(value: CharacteristicValue) {
        const action = await this.executeCommands(this.getOnOffCommands(value));
        action.on('update', (state) => {
            switch (state) {
                case ExecutionState.COMPLETED:
                    break;
                case ExecutionState.FAILED:
                    break;
            }
        });
    }

    protected getBrightnessCommands(value: CharacteristicValue): Command | Array<Command> {
        return new Command('setIntensity', value);
    }

    protected async setBrightness(value: CharacteristicValue) {
        const action = await this.executeCommands(this.getBrightnessCommands(value));
        action.on('update', (state) => {
            switch (state) {
                case ExecutionState.COMPLETED:
                    break;
                case ExecutionState.FAILED:
                    break;
            }
        });
    }

    protected getSaturationCommands(value: CharacteristicValue): Command | Array<Command> {
        return new Command('setHueAndSaturation', [this.hue?.value, value]);
    }

    protected async setSaturation(value: CharacteristicValue) {
        const action = await this.executeCommands(this.getSaturationCommands(value));
        action.on('update', (state) => {
            switch (state) {
                case ExecutionState.COMPLETED:
                    break;
                case ExecutionState.FAILED:
                    break;
            }
        });
    }

    protected onStateChanged(name: string, value: StateValue): boolean {
        switch (name) {
            case 'core:OnOffState':
                this.on?.updateValue(value === 'on');
                break;
            case 'core:IntensityState':
            case 'core:LightIntensityState':
                this.brightness?.updateValue(value);
                break;
            case 'core:ColorHueState':
                this.hue?.updateValue(value);
                break;
            case 'core:ColorSaturationState':
                this.saturation?.updateValue(value);
                break;
        }
        return false;
    }
}
