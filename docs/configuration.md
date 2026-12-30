# Configuration

[← Back to the README](../README.md)

The plugin settings in the Homebridge UI cover everything described here. This page is the reference for all options and for editing `config.json` directly.

The plugin settings have two tabs: **Connection** and [**Settings**](#the-settings-tab). On a new installation only the connection is shown: the tabs appear as soon as your TaHoma is connected.

*Connection* guides you through the first connection and shows an overview afterwards:

- **Local API:** choose *Directly in your home network* and confirm that Developer Mode is switched on. The page then searches your network for TaHoma gateways (or enter the IP address or PIN yourself). Paste the token of the gateway: it is checked right away.
- **Somfy cloud:** choose *Via the Somfy cloud* and enter your account. *Test login* logs in once and out again. The device list is not read, because Somfy limits it per day; after a rejected login the test pauses for a minute so that your account is not locked.
- **Devices** (local API): a switch per device chooses which ones appear in Apple Home. Devices switched off are added to the [hidden devices](#the-settings-tab); a hidden device is removed from Apple Home with its room and automations. A device type the plugin does not know yet is marked *Not supported yet*, with a link to report it (the link only contains the device type). *Edit* opens the settings of a device. With more than eight devices the list is grouped by type; click a group to open it.
- **Overview:** once connected, the tab shows the gateways with their tokens (or the password of the Somfy account) and the devices. Token and password are hidden, the eye button shows them. With the local API the tab tests the connection when it is opened.

Nothing is changed until you click *Save*. The page connects only to your gateway or the Somfy cloud server of the selected region. Switching an existing configuration between the local API and the Somfy cloud makes Apple Home see all devices as new ones; the page warns before that.

<details>
<summary>Screenshot of the Connection tab</summary>

![Connection tab with the overview](images/settings-connection.png)

</details>

## The Settings tab

- **General:** name of the configuration and a link to the connection.
- **Settings for single devices:** choose a device and change only what it needs, see [Device specific configuration](#device-specific-configuration). The page shows the settings that fit the kind of device.
- **Hidden from Apple Home:** names, types or radio protocols that should not appear (`exclude`).
- **Scenarios** (Somfy cloud): none, all or only certain TaHoma scenarios as switches (`exposeScenarios`).
- **Advanced:** update intervals, certificate check and debug log.

While the debug log is on, a red label *Debug log on* reminds you to switch it off again: at the device and its type (also in the *Connection* tab), or next to *Advanced* if it is on for all devices.

Settings that only exist in the JSON config stay as they are.

<details>
<summary>Screenshot of the Settings tab</summary>

![Settings tab](images/settings-form.png)

</details>

**Contents**

- [All options](#all-options)
- [Several gateways or accounts](#several-gateways-or-accounts)
- [Password and token in config.json](#password-and-token-in-configjson)
- [Device specific configuration](#device-specific-configuration)
- [Beta versions](#beta-versions)

## All options

| Option | Type | Default | Description |
|---|---|---|---|
| `service` | string | `somfy_europe` | `local` or the Somfy cloud of your region: `somfy_europe`, `somfy_australia`, `somfy_north_america` – see [Requirements](../README.md#requirements) |
| `user` | string | – | **Required.** Local: gateway PIN or IPv4 address. Cloud: account e-mail |
| `password` | string | – | **Required.** Local: API token. Cloud: account password. Saved by the plugin settings as `"enc:v1:…"`, see [below](#password-and-token-in-configjson) |
| `gatewayPin` | string | – | Local API with an IP address in `user`: the PIN of that gateway (`XXXX-XXXX-XXXX`). The connection is then only accepted from this gateway – its certificate must be issued for this PIN. Filled in by the search and the connection test in the *Connection* tab; without it, any gateway certificate of Overkiz is accepted |
| `gateway` / `token` | string | – | Aliases for `user` / `password` with the local API (names used by the former `homebridge-tahoma-local`) |
| `additionalGateways` | object[] | `[]` | Local API only: further gateways of the same installation, each with `gateway` (PIN or IPv4 address), `token` and, with an IP address, optionally `pin` (like `gatewayPin`) – see [below](#several-gateways-or-accounts) |
| `pollingPeriod` | number (s) | `5` local / `60` cloud | Update interval: how often the plugin asks the gateway for changes made elsewhere (TaHoma app, remote, other systems). Cloud: at least 10, at most 60 |
| `refreshPeriod` | number (min) | `5` local / `1440` cloud | Full refresh interval, in case a change was missed. Local API: re-reads the states the gateway knows (cheap, no radio traffic). Cloud: asks the gateway to query the devices – allowed only once a day, lower values cause `429 QUOTA_EXCEEDED`. `0` disables it. Devices without feedback (RTS) cannot report their state either way |
| `tlsInsecure` | boolean | `false` | Local API only: skip the gateway certificate check (by default verified against the [Overkiz root CA](https://ca.overkiz.com/overkiz-root-ca-2048.crt)). Use only if the connection fails with a certificate error |
| `exclude` | string[] | `[]` | Devices and scenarios to hide: name as shown in the log at startup (e.g. `Garage` from the line `Configure device Garage`) or in the TaHoma app, a type from the line below it (UI class or widget, e.g. `"PositionableHorizontalAwning"`) or a radio protocol (`"io"`, `"rts"`). One name per entry; several names separated by commas in one entry work as well. A hidden device is removed from Apple Home, including its room and automations |
| `exposeScenarios` | boolean / string[] | `false` | Cloud only (the local API offers no scenarios): show TaHoma scenarios as switches in Apple Home. `true` for all, or a list of scenario names for only these |
| `devicesConfig` | object[] | `[]` | Per-device settings, see [below](#device-specific-configuration) |
| `debug` | boolean | `false` | Detailed log for all devices (commands, states, requests to the gateway) – for troubleshooting. For a single device see [`devicesConfig`](#all-devices) |


## Several gateways or accounts

**Several gateways in one installation (local API).** Since TaHoma 2.8 an installation can use up to three gateways, e.g. to close radio gaps in a large house. Add the further gateways in the *Connection* tab (*Add another gateway*), which finds them in your network – each needs its own token from the TaHoma app. All devices then appear in the same bridge:

```json
{
  "platform": "Tahoma",
  "name": "TaHoma",
  "service": "local",
  "user": "192.168.1.10",
  "password": "<token of the first gateway>",
  "additionalGateways": [
    { "gateway": "192.168.1.11", "token": "<token of the second gateway>" }
  ]
}
```

- Commands go to the gateway of each device. A device reported by several gateways appears only once.
- If one gateway does not answer, its devices stay as they are (nothing is removed) and the plugin tries again; the others keep working.
- The first gateway stays in `user` / `password`, so an existing configuration and its accessories are kept when you add a gateway.
- With the **Somfy cloud** this is not needed: your account already includes all gateways of the installation, `additionalGateways` is ignored.

**Two homes** need two configurations – for example the local API at home and the Somfy cloud for a holiday home, or two separate Somfy accounts. Each configuration has its own settings and runs as its own child bridge – in the Home app, add that child bridge to the other home, so that its devices appear there. In the plugin settings, click *Add a second home* in the *Connection* tab; with several homes a selection appears above the tabs – both tabs show the selected one (*Remove this home* deletes it):

- Give each configuration its own `name`, and never use the same gateway twice.
- If both homes are in the **same Somfy account** (several installations), check after the first start that the cloud configuration shows only the devices of the holiday home – otherwise the devices of your home appear twice in Apple Home. Hide them there with *Hidden from Apple Home* in the *Settings* tab.
- Run each configuration as a separate **child bridge** (Homebridge settings → *Bridges*). Homebridge does not load the same platform twice in one bridge – it reports that the platform "is configured multiple times".
- After deleting a configuration (or its child bridge), remove its devices with Homebridge settings → *Remove Bridge Accessories* (choose that bridge only). Otherwise they stay in Homebridge's accessory cache and are still listed.

## Password and token in config.json

Since version 3.2 the plugin settings save the password (Somfy cloud) and the tokens (local API, also those of further gateways) encrypted as `"enc:v1:…"` instead of plain text. In the *Connection* tab you still enter them as usual. The plugin and the connection test read both forms.

- **The key** is random and belongs to your installation: the file `tahoma-secret.key` in the Homebridge storage directory (next to `config.json`, readable only by the Homebridge user). The plugin settings create it when a password or token is saved for the first time. It is not part of `config.json`, so a copy or a screenshot of `config.json` does not reveal the password or token.
- **Backups:** a Homebridge backup contains `config.json` and the key file, so a restored backup keeps working – and a backup should still be kept private.
- **New installation without the key file** (e.g. only `config.json` copied over), or a damaged key file: the plugin cannot read the password / token and says so in the log; the *Connection* tab shows the field empty. Enter the password / token again and save – a new key is created if needed.
- Values entered as plain text in the JSON config keep working. They are encrypted the next time you save in the plugin settings.
- The same value always gives the same text, so saving again without changes does not change `config.json`.
- **Going back to a version before 3.2:** older versions cannot read `"enc:v1:…"` (the gateway rejects the token, the Somfy login fails). After the downgrade, enter the token or password again in the plugin settings.

## Device specific configuration

Most devices work without any extra settings. `devicesConfig` (plugin settings: *Settings for single devices*) is only needed to adapt single devices or device types – for example a roller shutter installed the wrong way round, or an RTS shutter without position feedback.

One entry per device name or type: a name given twice is refused by the settings page (with the JSON config the last entry applies and the log shows a warning). A device can match several entries – its name and its type – and then gets the settings of both, the entry with its name winning.

<details>
<summary>Screenshot of the settings of a device</summary>

![Settings for single devices](images/settings-device-config.png)

</details>

### Which name to enter (`key`)

Each entry applies to the devices matching its `key`:

- **A device name** – as shown in the Homebridge log at startup, or as named in the TaHoma app:
  ```
  [TaHoma] Configure device Garage
  [TaHoma]   GarageDoor > PositionableGarageDoor
  ```
  Here the name is `Garage`.
- **A device type** – the words in the line below the name: the first one (UI class, e.g. `RollerShutter`, `Awning`, `GarageDoor`) applies to all devices of this kind, the second one (widget, e.g. `PositionableGarageDoor`) to all devices of this model.

When several entries match a device, their settings are combined; the more specific one wins (device name over widget over UI class).

```json
"devicesConfig": [
    { "key": "Bedroom blind", "blindMode": true },
    { "key": "UpDownRollerShutter", "defaultPosition": 50 },
    { "key": "Garage", "debug": true },
    { "key": "Alarm", "stayZones": "A,C" }
]
```

Only the settings that match the kind of device have an effect; the others are ignored for it. The plugin settings show only the matching ones.

### Roller shutters, awnings, screens, windows, curtains (WindowCovering)

| Setting | Type | Default | Description |
|---|---|---|---|
| `reverse` | boolean | `false` | Swap open and close (e.g. after a wrong installation) |
| `defaultPosition` | number | `0` | Only for devices without position feedback (RTS, up/down only): position shown after a command, e.g. `50` |
| `movementDuration` | number (s) | `0` | Only for devices without position feedback (RTS): time of a full movement from open to closed. Enables intermediate positions – the plugin stops the device after the calculated time, and the position in Apple Home follows the movement. Measure the time with a stopwatch. Movements started with the radio remote control are not visible; the next full opening or closing from Apple Home corrects the position (`0` = off) |
| `offsetMovementDuration` | number (s) | `0` | Used with `movementDuration`: extra time until the device actually starts moving |
| `lowSpeed` | boolean / string | `false` | Only for roller shutters that offer a low speed ("discreet" in the TaHoma app, command `setClosureAndLinearSpeed`, any widget): use the silent low speed. Without that command the log shows a warning and the shutter moves at normal speed. As string `"HH:MM-HH:MM"` only in that time slot (may span midnight, e.g. `"22:00-07:00"`) |

### Venetian and exterior blinds

| Setting | Type | Default | Description |
|---|---|---|---|
| `blindMode` | boolean | `false` | The main slider controls the slats: 100 % fully opens, 0 % fully closes, 1–99 % closes the blind and tilts the slats (99 % = horizontal, most light; 1 % = nearly closed) |
| `blindsOnRollerShutter` | boolean | `false` | Blinds driven by a roller shutter motor: at intermediate positions the blind moves a little further back so the slats stay open |

### Garage doors and gates (GarageDoorOpener)

| Setting | Type | Default | Description |
|---|---|---|---|
| `cyclic` | boolean | `false` | For doors without state feedback that close by themselves: show *closed* again after `cycleDuration` |
| `cycleDuration` | number (s) | `5` | Time until a cyclic door is shown as closed again |
| `pedestrianDuration` | number (s) | `0` | Gates without a pedestrian command (RTS): open for this time, then stop. Shown as an extra lock in Apple Home |

### Alarm systems

| Setting | Type | Default | Description |
|---|---|---|---|
| `stayZones` | string | `A` | Zones (A, B, C) armed in Apple Home's *Home* mode, e.g. `"A,C"` |
| `nightZones` | string | `B` | Zones (A, B, C) armed in Apple Home's *Night* mode |

### Heating

| Setting | Type | Default | Description |
|---|---|---|---|
| `derogationDuration` | number (h) | `1` | Atlantic / Thermor heating zones: duration of temporary temperature changes |
| `comfort` | number (°C) | `19` | Electrical heaters with pilot wire: temperature that stands for the comfort mode |
| `eco` | number (°C) | `17` | Electrical heaters with pilot wire: temperature that stands for the eco mode |

### All devices

| Setting | Type | Default | Description |
|---|---|---|---|
| `debug` | boolean | `false` | Troubleshooting: logs at startup which commands and states the gateway offers for this device, and more details about its commands (without changing the global `debug`) |

## Beta versions

Bigger changes – such as version 3.0.0 – are published as a **beta** first (e.g. `3.0.0-beta.1`) and become a regular version after they have been tested. Betas are not offered to users of the regular version.

- **Try a beta:** Homebridge UI → *Plugins* → ⋮ on this plugin → *Manage Version* → choose the beta, or run `npm install @tplnet/homebridge-tahoma@beta` in the Homebridge storage directory. While you run a beta, the Homebridge UI offers newer betas and later the regular version as updates.
- **Back to the regular version:** choose the latest regular version the same way, or `npm install @tplnet/homebridge-tahoma@latest`.
- Betas can contain errors – please report them as an [issue](https://github.com/tplnet/homebridge-tahoma/issues). Back up Homebridge before trying a beta of a new major version.

