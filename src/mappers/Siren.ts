import { Characteristics, Services } from '../Platform.js';
import { Characteristic } from 'homebridge';
import { Command, ExecutionState } from '../overkiz/index.js';
import Mapper from '../Mapper.js';
import type { CharacteristicValue } from 'homebridge';
import type { StateValue } from '../overkiz/index.js';

export default class Siren extends Mapper {
    protected mute: Characteristic | undefined;
    protected volume: Characteristic | undefined;

    protected registerMainService() {
        const service = this.registerService(Services.Speaker);
        this.mute = service.getCharacteristic(Characteristics.Mute);
        this.volume = service.getCharacteristic(Characteristics.Volume);

        this.mute.onSet(this.setMute.bind(this));
        this.volume.onSet(this.setVolume.bind(this));

        this.mute.updateValue(true);
        return service;
    }

    protected getMuteCommands(value: CharacteristicValue): Command | Array<Command> {
        return new Command(value ? 'off' : 'on');
    }

    protected async setMute(value: CharacteristicValue) {
        const action = await this.executeCommands(this.getMuteCommands(value));
        action.on('update', (state) => {
            switch (state) {
                case ExecutionState.COMPLETED:
                    break;
                case ExecutionState.FAILED:
                    break;
            }
        });
    }

    protected getVolumeCommands(value: CharacteristicValue): Command | Array<Command> {
        return new Command('setVolume', value);
    }

    protected async setVolume(value: CharacteristicValue) {
        const action = await this.executeCommands(this.getVolumeCommands(value));
        action.on('update', (state) => {
            switch (state) {
                case ExecutionState.COMPLETED:
                    break;
                case ExecutionState.FAILED:
                    break;
            }
        });
    }

    protected onStateChanged(name: string, value: StateValue) {
        switch (name) {
            case 'core:OnOffState':
                this.mute?.updateValue(value === 'off');
                break;
        }
    }
}