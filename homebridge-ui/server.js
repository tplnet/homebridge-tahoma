/**
 * Server part of the plugin settings page (Homebridge UI custom UI).
 * Runs only while the settings of the plugin are open in the Homebridge UI, and acts only when asked by the page:
 * - /discover: search the local network for TaHoma gateways, with and without Developer Mode (mDNS)
 * - /test: test the connection of all gateways of one configuration (local gateways or Somfy cloud)
 * - /conceal, /reveal: password and tokens of the configurations encrypted for saving ("enc:v1:…") and readable for
 *   the form, with the key of this installation in the Homebridge storage directory (created on the first save, see
 *   src/secret.ts); nothing leaves this computer
 * Connections go only to the TaHoma gateway in the local network or to the Somfy cloud server of the selected region.
 */
import { HomebridgePluginUiServer } from '@homebridge/plugin-ui-utils';

import { findGateways, testInstallation } from '../dist/setupCheck.js';
import { concealConfig, hasPlainSecret, loadKey, revealConfig } from '../dist/secret.js';

class UiServer extends HomebridgePluginUiServer {
    constructor() {
        super();
        this.onRequest('/discover', () => findGateways());
        const storage = this.homebridgeStoragePath;
        this.onRequest('/test', (config) => testInstallation(config ?? {}, loadKey(storage)));
        this.onRequest('/conceal', (configs) => {
            const list = Array.isArray(configs) ? configs : [];
            // the key file is created when the first password / token is saved
            const key = loadKey(storage, list.some(hasPlainSecret), console.warn);
            return key ? list.map((config) => concealConfig(config, key)) : list;
        });
        this.onRequest('/reveal', (configs) => {
            const key = loadKey(storage, false, console.warn);
            return (Array.isArray(configs) ? configs : []).map((config) => revealConfig(config, key));
        });
        this.ready();
    }
}

(() => new UiServer())();
