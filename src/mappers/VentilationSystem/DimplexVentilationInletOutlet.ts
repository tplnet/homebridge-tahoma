
import { Characteristics } from '../../Platform.js';
import { Command } from '../../overkiz/index.js';
import VentilationSystem from '../VentilationSystem.js';
import type { CharacteristicValue } from 'homebridge';

export default class DimplexVentilationInletOutlet extends VentilationSystem {
    protected getTargetStateCommands(value: CharacteristicValue): Command | Array<Command> {
        switch(value) {
            case Characteristics.TargetAirPurifierState.AUTO:
                return new Command('auto');
            case Characteristics.TargetAirPurifierState.MANUAL:
            default:
                return new Command('max');
        }
    }
}