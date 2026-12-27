<p align="center">
  <img src="https://raw.githubusercontent.com/tplnet/homebridge-tahoma/main/docs/images/icon.png" width="128" alt="Homebridge Somfy TaHoma (tplnet) icon">
</p>

# Homebridge Somfy TaHoma (tplnet)

[![verified-by-homebridge](https://img.shields.io/badge/homebridge-verified-blueviolet?color=%23491F59&style=flat&logoColor=%23FFFFFF&logo=homebridge)](https://github.com/homebridge/homebridge/wiki/Verified-Plugins)
[![npm](https://img.shields.io/npm/v/@tplnet/homebridge-tahoma)](https://www.npmjs.com/package/@tplnet/homebridge-tahoma)
[![CI](https://github.com/tplnet/homebridge-tahoma/actions/workflows/ci.yml/badge.svg)](https://github.com/tplnet/homebridge-tahoma/actions/workflows/ci.yml)
[![Compatibility & CVE check](https://github.com/tplnet/homebridge-tahoma/actions/workflows/compat.yml/badge.svg)](https://github.com/tplnet/homebridge-tahoma/actions/workflows/compat.yml)
[![Malware scan](https://github.com/tplnet/homebridge-tahoma/actions/workflows/malware.yml/badge.svg)](https://github.com/tplnet/homebridge-tahoma/actions/workflows/malware.yml)
[![CodeQL](https://github.com/tplnet/homebridge-tahoma/actions/workflows/codeql.yml/badge.svg)](https://github.com/tplnet/homebridge-tahoma/actions/workflows/codeql.yml)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/tplnet/homebridge-tahoma/badge)](https://scorecard.dev/viewer/?uri=github.com/tplnet/homebridge-tahoma)
[![npm beta](https://img.shields.io/npm/v/@tplnet/homebridge-tahoma/beta?label=beta)](https://www.npmjs.com/package/@tplnet/homebridge-tahoma?activeTab=versions)
[![License](https://img.shields.io/npm/l/@tplnet/homebridge-tahoma)](LICENSE)

Package: [`@tplnet/homebridge-tahoma`](https://www.npmjs.com/package/@tplnet/homebridge-tahoma)

Control your **Somfy TaHoma** devices – roller shutters, blinds, awnings, gates, garage doors, lights, heating, alarms, sensors – with **Apple Home** and Siri, through [Homebridge](https://homebridge.io).

*What is Homebridge?* A free, open-source program that runs at home (e.g. on a Raspberry Pi or a NAS) and brings devices without built-in Apple Home support into the Home app. This plugin connects it to your Somfy TaHoma gateway.

For **Somfy TaHoma** / TaHoma Switch / Connexoon – via the **local API** of your TaHoma gateway or via the Somfy cloud. **Rexel Energeasy Connect** (V2 or newer) works via the local API, with [limited support](#rexel-energeasy-connect-limited-support). Compatible devices of other brands on such a gateway (e.g. Atlantic, Velux, Profalux) get limited support as well. Other Overkiz based services (Cozytouch, Hi Kumo, Flexom, Energeasy cloud): see [Supported systems](#supported-systems).

> Based on [dubocr/homebridge-tahoma](https://github.com/dubocr/homebridge-tahoma) by Romain Duboc, maintained independently. Since version 3 the API client is built in (derived from [dubocr/overkiz-client](https://github.com/dubocr/overkiz-client)); it uses only Node.js built-ins and one small package for the gateway search.
> It is a **drop-in replacement**: the platform name stays `Tahoma`, so your configuration and your accessories in Apple Home are kept – see [Migrating](#migrating-from-homebridge-tahoma).
> Changes compared to the original: [CHANGELOG.md](CHANGELOG.md).

> **New in version 3.2:** **new plugin settings** that guide you through the connection and show your devices as cards (3.2.3), the **token and password are stored encrypted** in `config.json`, and the **connection is bound to your gateway** also when it is given by its IP address – see [Compatibility and security](#compatibility-and-security).
>
> **Version 3.1:** support for the **TaHoma 2.8 update with up to three gateways** in one installation – all devices in one configuration and one bridge – and for a **second home**, e.g. a holiday home with its own Somfy account, managed in the same plugin settings. See [Several gateways and homes](#several-gateways-and-homes).

<table>
  <tr>
    <td width="50%" valign="top"><img src="https://raw.githubusercontent.com/tplnet/homebridge-tahoma/main/docs/images/readme-connection.png" alt="Plugin settings, tab Connection: the TaHoma is connected, the devices are grouped by type"></td>
    <td width="50%" valign="top"><img src="https://raw.githubusercontent.com/tplnet/homebridge-tahoma/main/docs/images/settings-form.png" alt="Plugin settings, tab Settings: settings for single devices and hidden devices"></td>
  </tr>
  <tr>
    <td align="center"><b>Connection:</b> gateway, token and devices</td>
    <td align="center"><b>Settings:</b> only what differs from the default</td>
  </tr>
</table>

> **Note:** Private hobby project, developed in spare time with the help of AI tools. Use at your own risk; support is best effort. See the [disclaimer](#disclaimer).

## Contents

- [Requirements](#requirements)
- [Installation](#installation)
- [Migrating from homebridge-tahoma](#migrating-from-homebridge-tahoma)
- [Configuration](#configuration)
- [Several gateways and homes](#several-gateways-and-homes)
- [Local API (recommended)](#local-api-recommended)
- [Supported devices](#supported-devices)
- [Troubleshooting](#troubleshooting)
- [Compatibility and security](#compatibility-and-security)
- [Privacy](#privacy)
- [Documentation](#documentation)
- [Contributing](#contributing)
- [Releasing (maintainers)](#releasing-maintainers)
- [Disclaimer](#disclaimer)
- [License and credits](#license-and-credits)

## Requirements

- Homebridge 1.8 or 2.x (tested with Homebridge 2.6)
- Node.js 22, 24 or 26
- One of the supported services:

| `service` | Vendor | Products |
|---|---|---|
| `local` | Somfy local API | TaHoma, TaHoma Switch, Rexel Energeasy Connect (V2 or newer) – [set up the local API](#local-api-recommended) |
| `somfy_europe` | Somfy Europe | TaHoma, TaHoma Switch, Connexoon IO, Orange connectivity kit |
| `somfy_australia` | Somfy Australia | Connexoon RTS and other products in Australia |
| `somfy_north_america` | Somfy North America | TaHoma and other products in North America |

### Supported systems

The focus is on **Somfy TaHoma**. Other devices and gateways get limited support where they appear compatible:

| | What | Meaning |
|---|---|---|
| **Supported** | Somfy TaHoma with the local API or the Somfy cloud | Developed for it and tested in the maintainer's home (local API with roller shutters, awnings, garage door and lights) |
| **Limited support** | Devices of other brands on such a gateway (e.g. Atlantic heating and water heaters, Velux, Profalux), and all device types the maintainer does not have; [Rexel Energeasy Connect](#rexel-energeasy-connect-limited-support) with the local API | Expected to work, tested with simulated devices at most. Errors are fixed as far as possible with your logs |
| **Not available** | The clouds of Atlantic / Thermor / Sauter **Cozytouch**, Hitachi **Hi Kumo**, **Flexom** and Rexel **Energeasy** | The plugin does not connect to them: it logs an error and does nothing, your accessories are kept. Support would be possible in theory, as they use the same platform (Overkiz), but only with your help: somebody with such an account and devices who contributes and tests. If you would like to, please [open an issue](https://github.com/tplnet/homebridge-tahoma/issues) |

## Installation

**Homebridge UI (recommended):** open *Plugins*, search for `@tplnet/homebridge-tahoma`, install it and follow the *Connection* tab of its settings.

**Command line:**

```sh
npm install -g @tplnet/homebridge-tahoma
```

Then add the platform to your `config.json` (see [Configuration](#configuration)) and restart Homebridge.

## Migrating from homebridge-tahoma

Your configuration and your accessories in Apple Home are kept. Leave the `Tahoma` settings unchanged, back up Homebridge, uninstall `homebridge-tahoma`, **then** install `@tplnet/homebridge-tahoma` and restart.

> **Important:** never have both plugins installed at the same time, otherwise Apple Home loses the rooms, scenes and automations of these accessories. Step by step: [docs/migrating.md](https://github.com/tplnet/homebridge-tahoma/blob/main/docs/migrating.md).

## Configuration

### Local API (recommended)

```json
{
    "platforms": [
        {
            "platform": "Tahoma",
            "name": "TaHoma",
            "service": "local",
            "user": "2001-1234-5678",
            "password": "YOUR-LOCAL-API-TOKEN"
        }
    ]
}
```

`user` is the gateway PIN (or its IPv4 address), `password` the token from the TaHoma app – see [Local API](#local-api-recommended).

### Cloud

```json
{
    "platforms": [
        {
            "platform": "Tahoma",
            "name": "TaHoma",
            "service": "somfy_europe",
            "user": "user@example.com",
            "password": "MyPassw0rd"
        }
    ]
}
```

### More options

The most important options are `service`, `user` and `password`. All other options – update intervals, hidden devices, scenarios, settings for single devices, several gateways of one installation (TaHoma 2.8) – are described in **[docs/configuration.md](https://github.com/tplnet/homebridge-tahoma/blob/main/docs/configuration.md)**. The plugin settings in the Homebridge UI explain them as well.

- **Beta versions:** bigger changes (such as version 3.0.0) are published as a beta first – how to try one: [Beta versions](https://github.com/tplnet/homebridge-tahoma/blob/main/docs/configuration.md#beta-versions).

## Several gateways and homes

- **Several gateways in one installation (TaHoma 2.8, local API):** since the TaHoma update 2.8 an installation can use up to three gateways, e.g. to close radio gaps in a large house. Add the further gateways in the *Connection* tab of the plugin settings (*Add another gateway*) – all devices then appear in one bridge. If one gateway does not answer, its devices are kept and the others keep working. With the Somfy cloud nothing is needed: your account already includes all gateways.
- **A second home, e.g. a holiday home:** add a second configuration in the plugin settings (*Add a second home* in the *Connection* tab) – for example the local API at home and the Somfy cloud with the holiday home's own Somfy account. Run it as its own child bridge and add that bridge to the other home in the Home app.
- The **Connection** tab of the plugin settings guides you through connecting your gateways, shows whether the connection works and has a switch for each device that should appear in Apple Home.

Details: [Several gateways or accounts](https://github.com/tplnet/homebridge-tahoma/blob/main/docs/configuration.md#several-gateways-or-accounts).

## Local API (recommended)

The local API talks directly to your gateway in your home network: no cloud account in Homebridge, no internet dependency, no rate limits and state changes within seconds.

**Supported:** TaHoma and TaHoma Switch. **Limited support:** [Rexel Energeasy Connect](#rexel-energeasy-connect-limited-support). **Not supported:** the 1st generation square TaHoma box and the Connectivity Kit. **Connexoon:** reports differ. If the TaHoma app offers *Developer Mode* for your gateway (see below), try the local API, otherwise use the Somfy cloud.

1. Open the **TaHoma by Somfy** app.
2. Go to *Configure the installation* → *Access the parameters* of your gateway.
3. Tap the gateway PIN (e.g. `2001-1234-5678`) **7 times** quickly to enable *Developer Mode*.
4. Accept the terms and **generate a token**. Copy it right away – it is only shown once.
5. Configure the plugin with `"service": "local"`, the PIN as `user` and the token as `password`.

In the Homebridge UI, the tab **Connection** of the plugin settings guides you through these steps: it finds the gateways in your network and checks your token as soon as you paste it.

The gateway is found in your network by its PIN (mDNS). If Homebridge runs in another network or VLAN, use the gateway's IP address as `user` (preferably with a fixed DHCP lease).

> **Note:** cloud and local API use different device identifiers. Switching an existing setup from cloud to local makes Apple Home see all accessories as new ones – rooms and automations have to be set up again.

More information: [Somfy TaHoma Developer Mode](https://github.com/Somfy-Developer/Somfy-TaHoma-Developer-Mode).

### Rexel Energeasy Connect (limited support)

Energeasy Connect gateways (V2 or newer) are based on the same platform (Overkiz) as the TaHoma and offer the same local API. A user confirmed that the plugin works with a V2 gateway, with roller shutters, a garage door and a water heater. The maintainer has no such gateway and cannot test it: problems are handled as far as possible with your logs, without guarantee.

- Create the token in the **Energeasy Connect** app: *Settings* → *My home* → *Maintenance* → your gateway → *Local API*.
- Then set up the plugin like for a TaHoma with the local API.
- The first Energeasy Connect gateway and the Energeasy cloud are not supported in version 3.

## Supported devices

Roller shutters, exterior and interior venetian blinds, adjustable slats, awnings, pergolas, screens, curtains, swinging shutters, windows and window handles, garage doors and gates, door locks, lights and on/off switches, sirens and alarms, heating (Somfy thermostats and valves, Atlantic io heaters and towel dryers), water heaters, ventilation, and sensors for temperature, humidity, light, air quality, smoke, water, rain, contact, occupancy and electricity consumption. Which of them are tested with real devices: see [Supported systems](#supported-systems).

A device type that is not supported shows up in the log as *"… not supported"*. Please [open an issue](https://github.com/tplnet/homebridge-tahoma/issues) with that log line and the device's widget name.

## Troubleshooting

Common problems and what to do – gateway not found, certificate errors, `429 QUOTA_EXCEEDED`, states not updated – are described in **[docs/troubleshooting.md](https://github.com/tplnet/homebridge-tahoma/blob/main/docs/troubleshooting.md)**. For a detailed log, set `"debug": true` and restart Homebridge.

## Compatibility and security

- **Newest Homebridge:** tested weekly and before every release with the latest Homebridge version and its beta, on Node.js 22, 24 and 26 ([workflow](https://github.com/tplnet/homebridge-tahoma/actions/workflows/compat.yml)).
- **No known vulnerabilities:** a release with a known vulnerability (CVE) in its runtime dependencies is not published.
- **Malware scan:** all dependencies and the package itself, weekly and before every release ([workflow](https://github.com/tplnet/homebridge-tahoma/actions/workflows/malware.yml)).
- **Up-to-date dependencies:** weekly updates by Dependabot, each with all checks.
- **Code analysis:** [CodeQL](https://github.com/tplnet/homebridge-tahoma/actions/workflows/codeql.yml) on every change, security practices rated by [OpenSSF Scorecard](https://scorecard.dev/viewer/?uri=github.com/tplnet/homebridge-tahoma).
- **Protected releases:** published with provenance, and only after the maintainer approves them.
- **Token and password encrypted** in `config.json` when saved in the plugin settings.
- **Only your gateway** (local API): the plugin checks the certificate, with the gateway PIN another device in the network cannot pose as your gateway.

How this works in detail: [docs/security.md](https://github.com/tplnet/homebridge-tahoma/blob/main/docs/security.md). Found a security issue? Please report it privately via GitHub (*Security* → *Report a vulnerability*) instead of a public issue.

## Privacy

This plugin collects **no data about you** and contains **no telemetry, analytics or tracking**. It does not connect to the author or any other third party.

- **Local API:** connects only to your TaHoma gateway. **Nothing leaves your home network.**
- **Somfy cloud:** connects only to the Somfy server of your region.
- **Credentials** stay in the `config.json` of your Homebridge; the token and password are never written to the log.
- **Commands** carry a label with the device name (e.g. *"Kitchen - Close 100% - Apple Home"*). With the Somfy cloud it is sent to Somfy and shown in the history of the TaHoma app.

All connections, and what is stored or sent: [docs/privacy.md](https://github.com/tplnet/homebridge-tahoma/blob/main/docs/privacy.md).

## Documentation

- [Configuration](https://github.com/tplnet/homebridge-tahoma/blob/main/docs/configuration.md) – all options, several gateways or accounts, settings for single devices (with screenshots of the settings form), beta versions
- [Migrating](https://github.com/tplnet/homebridge-tahoma/blob/main/docs/migrating.md) – from `homebridge-tahoma`, step by step
- [Troubleshooting](https://github.com/tplnet/homebridge-tahoma/blob/main/docs/troubleshooting.md) – common problems, debug log, reporting a problem
- [Compatibility and security](https://github.com/tplnet/homebridge-tahoma/blob/main/docs/security.md) – checks, release chain, encryption, certificate of the gateway
- [Privacy](https://github.com/tplnet/homebridge-tahoma/blob/main/docs/privacy.md) – all connections, what is stored or sent
- [Releasing](https://github.com/tplnet/homebridge-tahoma/blob/main/docs/releasing.md) – for maintainers
- [Development](https://github.com/tplnet/homebridge-tahoma/blob/main/docs/development.md) – building, tests, rules for changes
- [Changelog](CHANGELOG.md)

## Contributing

Bug reports, device support requests and pull requests are welcome: <https://github.com/tplnet/homebridge-tahoma/issues>. What to include: see [Reporting a problem](https://github.com/tplnet/homebridge-tahoma/blob/main/docs/troubleshooting.md#reporting-a-problem). For changes to the code see [Development](https://github.com/tplnet/homebridge-tahoma/blob/main/docs/development.md).

## Releasing (maintainers)

See [docs/releasing.md](https://github.com/tplnet/homebridge-tahoma/blob/main/docs/releasing.md).

## Disclaimer

This is a private development project. It exists to keep the plugin compatible with current Homebridge releases, to apply security updates, to add features and to fix bugs.

- It is developed in spare time and with the help of AI tools. Every change goes through the automated checks described under [Compatibility and security](#compatibility-and-security) and is tested with real devices where possible, but mistakes can still happen.
- **Use at your own risk.** The plugin is provided as is, without any warranty (see the [Apache License 2.0](LICENSE)).
- Questions, bug reports and feature requests are welcome and are handled on a best-effort basis. There is no guaranteed response time and no guarantee that a request will be implemented.
- This project is not affiliated with or endorsed by Somfy, Overkiz, Apple or the Homebridge project. All product names are trademarks of their respective owners.

## License and credits

[Apache License 2.0](LICENSE). Original work © Romain Duboc and contributors – thank you for creating and maintaining this plugin for years. Modifications © 2026 tplnet, see [NOTICE](NOTICE).
