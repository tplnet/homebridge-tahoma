import { Command } from '../../overkiz/index.js';
import RollerShutter from '../RollerShutter.js';
import type { CharacteristicValue } from 'homebridge';

export default class RTSGeneric extends RollerShutter {
    protected getTargetCommands(value: CharacteristicValue) {
        if(value === 0) {
            return new Command('down');
        } else {
            return new Command('up');
        }
    }
}