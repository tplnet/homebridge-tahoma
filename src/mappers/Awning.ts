import RollerShutter from './RollerShutter.js';
import { Command } from '../overkiz/index.js';
import type { StateValue } from '../overkiz/index.js';

export default class Awning extends RollerShutter {
    /**
	* Triggered when Homekit try to modify the Characteristic.TargetPosition
	* HomeKit '0' (Close) => 0% Deployment
	* HomeKit '100' (Open) => 100% Deployment
	**/
    protected getTargetCommands(value: number) {
        if(this.stateless) {
            if(value === 100) {
                return new Command(this.reverse ? 'undeploy' : 'deploy');
            } else if(value === 0) {
                return new Command(this.reverse ? 'deploy' : 'undeploy');
            } else {
                if(this.movementDuration > 0) {
                    const delta = value - Number(this.currentPosition!.value);
                    if(this.reverse) {
                        return new Command(delta > 0 ? 'undeploy' : 'deploy');
                    } else {
                        return new Command(delta > 0 ? 'deploy' : 'undeploy');
                    }
                } else {
                    return new Command('my');
                }
            }
        } else {
            return new Command('setDeployment', this.reversedValue(value));
        }
    }

    protected reversedValue(value: number) {
        return this.reverse ? (100-value) : value;
    }

    protected onStateChanged(name: string, value: StateValue) {
        switch(name) {
            case 'core:DeploymentState':
                if (!this.device.hasState('core:TargetClosureState')) {
                    this.updateIdlePosition(this.reversedValue(value));
                } else {
                    this.updateCurrentPosition(this.reversedValue(value));
                }
                break;
            case 'core:ClosureState':
                if (!this.device.hasState('core:TargetClosureState')) {
                    this.updateIdlePosition(this.reversedValue(value));
                } else {
                    this.updateCurrentPosition(this.reversedValue(value));
                }
                break;
            case 'core:TargetClosureState':
                this.targetPosition?.updateValue(this.reversedValue(value));
                if(!this.device.hasState('core:ClosureState')) {
                    this.updateCurrentPosition(this.reversedValue(value));
                }
                break;
        }
    }
}