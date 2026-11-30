import type { HAP, Characteristic, WithUUID } from 'homebridge';

// Perms and Formats come from api.hap at runtime: the plugin must not import the homebridge package itself

export let CurrentShowerCharacteristic: WithUUID<{ new(): Characteristic }>;
export let TargetShowerCharacteristic: WithUUID<{ new(): Characteristic }>;
export let MyPositionCharacteristic: WithUUID<{ new(): Characteristic }>;
export let ProgCharacteristic: WithUUID<{ new(): Characteristic }>;
export let EcoCharacteristic: WithUUID<{ new(): Characteristic }>;
export let TotalConsumptionCharacteristic: WithUUID<{ new(): Characteristic }>;
export let CurrentConsumptionCharacteristic: WithUUID<{ new(): Characteristic }>;

export class CustomCharacteristics {
    constructor(hap: HAP) {
        CurrentShowerCharacteristic = class extends hap.Characteristic {

            public static readonly UUID: string = '10000001-0000-1000-8000-0026BB765291';

            constructor() {
                super('Current Shower', CurrentShowerCharacteristic.UUID, {
                    format: hap.Formats.INT,
                    minValue: 0,
                    maxValue: 8,
                    minStep: 1,
                    perms: [hap.Perms.NOTIFY, hap.Perms.PAIRED_READ],
                });
                this.value = this.getDefaultValue();
            }
        };

        TargetShowerCharacteristic = class extends hap.Characteristic {

            public static readonly UUID: string = '10000002-0000-1000-8000-0026BB765291';

            constructor() {
                super('Target Shower', TargetShowerCharacteristic.UUID, {
                    format: hap.Formats.INT,
                    minValue: 0,
                    maxValue: 8,
                    minStep: 1,
                    perms: [hap.Perms.NOTIFY, hap.Perms.PAIRED_READ, hap.Perms.PAIRED_WRITE],
                });
                this.value = this.getDefaultValue();
            }
        };

        MyPositionCharacteristic = class extends hap.Characteristic {

            public static readonly UUID: string = '10000003-0000-1000-8000-0026BB765291';

            constructor() {
                super('My', MyPositionCharacteristic.UUID, {
                    format: hap.Formats.BOOL,
                    perms: [hap.Perms.NOTIFY, hap.Perms.PAIRED_READ, hap.Perms.PAIRED_WRITE],
                });
                this.value = this.getDefaultValue();
            }
        };

        ProgCharacteristic = class extends hap.Characteristic {

            public static readonly UUID: string = '10000004-0000-1000-8000-0026BB765291';

            constructor() {
                super('Prog', ProgCharacteristic.UUID, {
                    format: hap.Formats.BOOL,
                    perms: [hap.Perms.NOTIFY, hap.Perms.PAIRED_READ, hap.Perms.PAIRED_WRITE],
                });
                this.value = this.getDefaultValue();
            }
        };

        EcoCharacteristic = class extends hap.Characteristic {

            public static readonly UUID: string = '10000005-0000-1000-8000-0026BB765291';

            constructor() {
                super('Eco', EcoCharacteristic.UUID, {
                    format: hap.Formats.BOOL,
                    perms: [hap.Perms.NOTIFY, hap.Perms.PAIRED_READ, hap.Perms.PAIRED_WRITE],
                });
                this.value = this.getDefaultValue();
            }
        };

        TotalConsumptionCharacteristic = class extends hap.Characteristic {

            public static readonly UUID: string = 'E863F10C-079E-48FF-8F27-9C2605A29F52';

            constructor() {
                super('Total Consumption', TotalConsumptionCharacteristic.UUID, {
                    format: hap.Formats.FLOAT,
                    unit: 'kWh',
                    minValue: 0,
                    maxValue: 1000000,
                    minStep: 0.1,
                    perms: [hap.Perms.NOTIFY, hap.Perms.PAIRED_READ],
                });
                this.value = this.getDefaultValue();
            }
        };

        CurrentConsumptionCharacteristic = class extends hap.Characteristic {

            public static readonly UUID: string = 'E863F10D-079E-48FF-8F27-9C2605A29F52';

            constructor() {
                super('Current Consumption', CurrentConsumptionCharacteristic.UUID, {
                    format: hap.Formats.FLOAT,
                    unit: 'W',
                    minValue: 0,
                    maxValue: 12000,
                    minStep: 0.1,
                    perms: [hap.Perms.NOTIFY, hap.Perms.PAIRED_READ],
                });
                this.value = this.getDefaultValue();
            }
        };
    }
}
