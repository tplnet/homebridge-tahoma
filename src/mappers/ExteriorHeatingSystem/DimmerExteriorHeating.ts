import { Characteristic } from 'homebridge';
import { Command, ExecutionState } from '../../overkiz/index.js';
import { Characteristics, Services } from '../../Platform.js';
import ExteriorHeatingSystem from '../ExteriorHeatingSystem.js';
import type { StateValue } from '../../overkiz/index.js';

export default class DimmerExteriorHeating extends ExteriorHeatingSystem {
    protected level: Characteristic | undefined;

    protected registerMainService() {
        const service = this.registerService(Services.Lightbulb);
        this.on = service.getCharacteristic(Characteristics.On);

        this.on.onSet(this.setOn.bind(this));

        this.level = service.getCharacteristic(Characteristics.Brightness);
        this.level.onSet(this.debounce(this.setBrightness, [0, 100]));
        return service;
    }

    protected async setBrightness(value: number) {
        const action = await this.executeCommands(new Command('setLevel', 100 - value));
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
        value = 100 - value;
        switch (name) {
            case 'core:LevelState':
                this.level?.updateValue(value);
                this.on?.updateValue(value === 0 ? 0 : 1);
                break;
        }
        return false;
    }
}