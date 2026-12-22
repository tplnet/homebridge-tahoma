import { Characteristics, Services } from '../Platform.js';
import { Characteristic } from 'homebridge';
import { Command, ExecutionState } from '../overkiz/index.js';
import Mapper from '../Mapper.js';
import type { CharacteristicValue } from 'homebridge';
import type { StateValue } from '../overkiz/index.js';

export default class OnOff extends Mapper {
    protected on: Characteristic | undefined;

    protected registerMainService() {
        const service = this.registerService(Services.Switch);
        this.on = service.getCharacteristic(Characteristics.On);

        this.on.onSet(this.setOn.bind(this));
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

    protected onStateChanged(name: string, value: StateValue): boolean {
        switch (name) {
            case 'core:OnOffState':
                this.on?.updateValue(value === 'on');
                break;
        }
        return false;
    }
}