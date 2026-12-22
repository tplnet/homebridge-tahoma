import Mapper from './Mapper.js';

/** A mapper class as the device mappers in `src/mappers/` export it */
export type MapperClass = new (...args: ConstructorParameters<typeof Mapper>) => Mapper;

/**
 * The mapper for a device: the most specific one that exists, else the generic one.
 *
 * 1. `mappers/<uiClass>/<widgetName>/<uniqueName>.js` (one device model)
 * 2. `mappers/<uiClass>/<widgetName>.js` (one widget)
 * 3. `mappers/<uiClass>.js` (one device class)
 * 4. `Mapper` (generic: device information only)
 */
export async function loadMapper(uiClass: string, widgetName: string, uniqueName: string): Promise<MapperClass> {
    return import(`./mappers/${uiClass}/${widgetName}/${uniqueName}.js`)
        .catch(() => import(`./mappers/${uiClass}/${widgetName}.js`))
        .catch(() => import(`./mappers/${uiClass}.js`))
        .then((module) => module.default as MapperClass)
        .catch(() => Mapper as unknown as MapperClass);
}
