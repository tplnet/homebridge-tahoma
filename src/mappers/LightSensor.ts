import { Characteristics, Services } from '../Platform.js';
import { Characteristic } from 'homebridge';
import Mapper from '../Mapper.js';
import type { StateValue } from '../overkiz/index.js';

export default class LightSensor extends Mapper {
    protected lightLevel: Characteristic | undefined;

    protected registerMainService() {
        const service = this.registerService(Services.LightSensor);
        this.lightLevel = service.getCharacteristic(Characteristics.CurrentAmbientLightLevel);
        return service;
    }

    protected onStateChanged(name: string, value: StateValue) {
        switch (name) {
            case 'core:LuminanceState':
                this.lightLevel?.updateValue(Math.max(value, 0.0001)); // smallest value of Apple Home
                break;
        }
    }
}