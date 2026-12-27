# Privacy

[← Back to the README](../README.md)

This plugin collects **no data about you** and contains **no telemetry, analytics or tracking**. It does not connect to the author or any other third party.

Network connections depend on the selected `service`:

| Service | Connections |
|---|---|
| `local` | Only to **your TaHoma gateway in your home network** (HTTPS, port 8443), plus an mDNS lookup in the local network when the gateway is configured by its PIN. **Nothing leaves your network.** |
| `somfy_europe` | Only to the Somfy cloud server `https://ha101-1.overkiz.com` (HTTPS) |
| `somfy_australia` | Only to the Somfy cloud server `https://ha201-1.overkiz.com` (HTTPS) |
| `somfy_north_america` | Only to the Somfy cloud server `https://ha401-1.overkiz.com` (HTTPS) |

The addresses are fixed in the code ([`src/overkiz/CloudApiClient.ts`](https://github.com/tplnet/homebridge-tahoma/blob/main/src/overkiz/CloudApiClient.ts)); all requests go to the Overkiz end-user API under `/enduser-mobile-web/`. The certificate of the local gateway is checked against the Overkiz root CA, which is built into the plugin – it is not downloaded.

The **Connection** tab of the plugin settings uses the same connections. Local API: it searches your network after you confirmed that Developer Mode is switched on, checks a token when you enter it, and tests a configured gateway when you open the settings. Somfy cloud: only when you click *Test login*.

What is stored or sent:

- **Credentials** (gateway PIN/IP and token, or account e-mail and password) are kept in Homebridge's `config.json`, like for every Homebridge plugin. The plugin does not store them anywhere else and never writes the token or password to the log. Since version 3.2 the plugin settings save the **token and password encrypted** (`"enc:v1:…"`) instead of plain text, with a random key of your installation in the file `tahoma-secret.key` in the Homebridge storage directory. A copy or screenshot of `config.json` does not reveal them; a Homebridge backup contains the key file as well, so keep backups private as before. Plain values entered in the JSON config still work. [Details](configuration.md#password-and-token-in-configjson)
- **Accessory cache**: Homebridge stores device names and IDs in its accessory cache.
- **Log**: operational messages (commands, states, errors) go to the Homebridge log; with `"debug": true` also the requested gateway paths.
- **Command label**: each command carries a label made of the device name, the command and *"Apple Home"* (e.g. *"Kitchen - Close 100% - Apple Home"*). With the local API it stays on your gateway; the TaHoma app does not show these commands in its history. With the Somfy cloud it is sent to Somfy and shown in the history of the TaHoma app.

The package has no install scripts, and its runtime dependencies do not send data anywhere either.
