import { Characteristics } from '../../Platform.js';
import ContactSensor from '../ContactSensor.js';
import type { StateValue } from '../../overkiz/index.js';

export default class WaterDetectionSensor extends ContactSensor {
    protected onStateChanged(name: string, value: StateValue) {
        switch(name) {
            case 'core:WaterDetectionState ':
                this.state?.updateValue(
                    value === 'detected' ? 
                        Characteristics.ContactSensorState.CONTACT_DETECTED :
                        Characteristics.ContactSensorState.CONTACT_NOT_DETECTED,
                );
                break;
        }
    }
}