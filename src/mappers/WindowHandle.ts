import { Characteristics } from '../Platform.js';
import ContactSensor from './ContactSensor.js';
import type { StateValue } from '../overkiz/index.js';

export default class WindowHandle extends ContactSensor {
    protected onStateChanged(name: string, value: StateValue) {
        switch (name) {
            case 'core:ThreeWayHandleDirectionState':
                switch (value) {
                    case 'closed':
                        this.state?.updateValue(Characteristics.ContactSensorState.CONTACT_DETECTED);
                        break;
                    case 'tilt':
                    case 'open':
                        this.state?.updateValue(Characteristics.ContactSensorState.CONTACT_NOT_DETECTED);
                        break;
                }
                break;
            case 'core:OpenClosedState':
                switch (value) {
                    case 'closed':
                        this.state?.updateValue(Characteristics.ContactSensorState.CONTACT_DETECTED);
                        break;
                    case 'open':
                        this.state?.updateValue(Characteristics.ContactSensorState.CONTACT_NOT_DETECTED);
                        break;
                }
                break;
            default:
                super.onStateChanged(name, value); // battery and fault
                break;
        }
    }
}