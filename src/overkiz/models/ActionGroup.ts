import Action from './Action.js';

/** Scenario of the TaHoma app (cloud only) */
interface ActionGroup {
    oid: string;
    label: string;
    actions: Action[];
    metadata?: string;
}

export default ActionGroup;
