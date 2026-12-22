import { Characteristic } from 'homebridge';
import Mapper from '../Mapper.js';
import { Characteristics, Services } from '../Platform.js';
import type { StateValue } from '../overkiz/index.js';

export default class RemoteController extends Mapper {
    protected event: Characteristic | undefined;

    protected registerMainService() {
        throw new Error('Service RemoteController not implemented');
        const service = this.registerService(Services.StatelessProgrammableSwitch);
        this.event = service.getCharacteristic(Characteristics.ProgrammableSwitchEvent);
        return service;
    }
    
    
    protected onStateChanged(name: string, value: StateValue) {
        switch(name) {
            default: this.event?.updateValue(value);
        }
    }
}