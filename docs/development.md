# Development

[← Back to the README](../README.md)

```sh
git clone https://github.com/tplnet/homebridge-tahoma.git
cd homebridge-tahoma
npm ci --ignore-scripts
npm run lint
npm run build
npm test             # needs the build; simulated gateway and Somfy cloud, no device needed
npm run coverage     # the same tests with a coverage report, only for information
npm run smoke        # starts Homebridge with the plugin (compatibility check)
npm audit --omit=dev # must report 0 vulnerabilities
```

To test the newest Homebridge version, install it temporarily with `npm install --no-save homebridge@latest`. The test with several gateways needs the address 127.0.0.2 on the loopback interface (available on Linux by default).

Publishing a new version: see [releasing.md](releasing.md).

## Where to find what

- `src/overkiz/`: client for the local API and the Somfy cloud
- `src/mappers/`: one class per kind of device, chosen by widget and UI class (`src/mapperLoader.ts`)
- `homebridge-ui/`: plugin settings. Functions without DOM access are in `public/setup.js` and are tested. A new option for single devices needs an entry in `public/options.js`
- `test/random-values.js`: rules that must hold for any input (names, lists, gateway PINs in the log, encryption), checked with random values
- `test/mappers.mjs`: device types with the real HAP library. Please add a case for each change to a mapper

## Rules for changes

- **Accessory IDs and the platform name `Tahoma` never change.** Rooms, scenes and automations in Apple Home depend on them.
- **When in doubt, no accessory is removed**, e.g. if a gateway does not answer or reports no devices (`src/removalPlan.ts`).
- **The Somfy cloud limits its requests.** The device list may only be read once per day and session.
- Nothing is imported from `homebridge` at runtime, only types. Values such as `HAPStatus` come from `api.hap`.
- Code, comments, documentation and commit messages are in English. Texts for users say "Apple Home", not "HomeKit".
- No real credentials, tokens, gateway PINs, device names or IP addresses in code, tests and issues. Use invented values, e.g. `192.0.2.10`.
- Not every request is implemented: the plugin should stay small and testable. Please open an issue before a larger change.
