import { EventEmitter } from 'events';
import Action from './Action.js';

export enum ExecutionState {
    INITIALIZED = 'INITIALIZED',
    NOT_TRANSMITTED = 'NOT_TRANSMITTED',
    TRANSMITTED = 'TRANSMITTED',
    IN_PROGRESS = 'IN_PROGRESS',
    COMPLETED = 'COMPLETED',
    FAILED = 'FAILED',
    TIMED_OUT = 'TIMED_OUT'
}

export class ExecutionError extends Error {
    public readonly state: ExecutionState;
    constructor(state: ExecutionState, error: any) {
        super(error);
        this.state = state;
    }
}

export interface ExecutionStateEvent {
    readonly timestamp: number;
    readonly setupOID: string;
    readonly execId: string;
    readonly newState: ExecutionState;
    readonly ownerKey: string;
    readonly type: number;
    readonly subType: number;
    readonly oldState: ExecutionState;
    readonly timeToNextState: number;
    readonly name: string;
    readonly failureType?: string;
    readonly failureTypeCode?: number;
    readonly failedCommands?: Array<{ deviceURL: string; rank?: number; failureType?: string; failureTypeCode?: number }>;
}

export default class Execution extends EventEmitter {
    public actions: Action[] = [];
    public metadata = null;

    constructor(public label: string, action?: Action) {
        super();
        if (action) {
            this.addAction(action);
        }
    }

    toJSON() {
        return {
            label: this.label,
            actions: this.actions,
        };
    }

    addAction(action: Action) {
        this.actions.push(action);
    }

    /** onError: called when a listener fails, so an error of one device does not affect the others */
    onStateUpdate(state: ExecutionState, event: ExecutionStateEvent | null, onError: (error: unknown) => void) {
        const notify = (target: EventEmitter, newState: ExecutionState, data: object | null) => {
            try {
                target.emit('update', newState, data);
            } catch (error) {
                onError(error);
            }
        };
        notify(this, state, event);
        const failedCommands = Array.isArray(event?.failedCommands) ? event.failedCommands : [];
        if (state === ExecutionState.FAILED && failedCommands.length > 0) {
            // Executions with several devices (e.g. an Apple Home scene): only the devices listed in
            // failedCommands failed, the others completed. The failure reason may be sent per command
            // or only for the whole execution (failureType / failureTypeCode).
            this.actions.forEach((action) => {
                const failure = failedCommands.find((c: { deviceURL: string }) => c.deviceURL === action.deviceURL);
                if (failure) {
                    notify(action, ExecutionState.FAILED, {
                        ...event,
                        ...failure,
                        failureType: failure.failureType ?? event!.failureType ?? failure.failureTypeCode ?? event!.failureTypeCode,
                    });
                } else {
                    notify(action, ExecutionState.COMPLETED, event);
                }
            });
        } else {
            this.actions.forEach((action) => notify(action, state, event));
        }
    }
}
