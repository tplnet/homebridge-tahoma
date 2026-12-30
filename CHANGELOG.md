## 3.2.5-beta.3 (2026-12-30)

### Added

- **Plugin settings: a red label *Debug log on* as a reminder.** It appears as soon as the debug log is switched on for a device or a device type, on the *Settings* tab and at the device in the *Connection* tab, also at a closed group. If the debug log is on for all devices, the label is next to *Advanced*

## 3.2.5-beta.2 (2026-12-28)

### Changed

- **Plugin settings: both tabs start with the same heading.** It shows the plugin icon, the state of the connection and how many devices appear in Apple Home, on the *Settings* tab the name of the plugin. The button *Test again* moved there
- Smaller npm package: without the workflows and issue templates of the GitHub repository

## 3.2.5-beta.1 (2026-12-28)

### Added

- **Signed releases:** the package and its signed build provenance are attached to the GitHub release, so that everyone can check that it was built from this repository. How to: [docs/security.md](https://github.com/tplnet/homebridge-tahoma/blob/main/docs/security.md)

### Changed

- **Description of the plugin and note in the settings:** they name the brands with limited support (Rexel Energeasy Connect, Atlantic, Velux, Profalux)
- **Shorter README**, details moved to `docs/`. The device report on GitHub can also be used for devices that work
- For contributors: tests with random values, `npm run lint` also checks the plugin settings, CI shows the test coverage

### Fixed

- **Plugin settings: a device with a comma in its name (e.g. *Bath, left*) is shown again completely.** After hiding it and showing it again, the parts of its name (*Bath*, *left*) stayed in the list of hidden devices and could hide another device with that name
- **Plugin settings: devices without a name can be hidden**
- **Plugin settings: hidden devices entered with several quotes** are shown the same way as the plugin reads them

## 3.2.4 (2026-12-26)

Many fixes, above all for the Somfy cloud, for movements that are changed or stopped on the way, and for homes with several gateways. Updating is recommended, especially with the Somfy cloud. Your configuration stays as it is. Tested as 3.2.4-beta.1 to beta.6 in a separate test Homebridge (local API, Somfy cloud, new installation) and in the maintainer's live system (24 devices: roller shutters, awnings, lights, garage door). Heating, water heating, sensors, blinds, alarm systems and devices without position feedback (RTS) are tested with simulated devices only.

### Added

- **Plugin settings: a TaHoma without Developer Mode is recognised.** The search shows the gateway and tells you that Developer Mode is probably switched off, instead of finding nothing

### Fixed

Somfy cloud:

- **Garage doors and gates no longer jump back to the old state right after a command.** The plugin took a normal step of every command (*NOT_TRANSMITTED*) for a failure and ignored its result. For the same reason roller shutters did not show their movement, devices without position feedback (RTS) did not follow and scenario switches stayed on
- **Scenario switches are no longer removed from Apple Home when the scenarios cannot be loaded at the start**, e.g. during an outage. Before, their rooms and automations were lost. Tested with a simulated cloud only
- **Short outages while devices are moving (*Somfy cloud not reachable (ECONNRESET)*):** the plugin used connections the server had probably just closed. It now opens a new one for each request

Several gateways and start (local API):

- **A gateway that reports no devices, e.g. while it is starting, is asked again automatically.** Before, this needed a restart of Homebridge. With several gateways the accessories of the empty one were removed from Apple Home; now they stay

Roller shutters, awnings, blinds, garage doors, lights:

- **The slider no longer jumps back when you choose a new position during a movement.** The gateway reported the target of the movement before a little late, mainly with the Somfy cloud. The Homebridge UI even sent the old position again
- **Devices that stop somewhere else than requested no longer stay at "Opening" or "Closing".** Some motors run past a new position in the same direction up to the end, in the TaHoma app as well. Apple Home now shows where the device really is. The same applies when a movement failed or timed out
- **Garage doors and gates: a door told to close while it is opening shows *Closing* right away**, not *Open* until it is closed
- **Lights and switches no longer stay on in Apple Home when the command did not get through.** Apple Home shows the state the gateway reports again. The same applies to the brightness
- **Devices without position feedback (RTS) with a movement duration:** the position in Apple Home follows the movement, and a new position on the way is calculated from where the device is at that moment. Before, the direction and the time could be wrong. *My* while moving shows where the device stopped. Tested with a simulated motor only: [reports](https://github.com/tplnet/homebridge-tahoma/issues) with a debug log are welcome
- **Blinds with *Driven by a roller shutter motor*** moved back in the wrong direction after a movement, e.g. nearly open after closing. They now move back by 2 % at positions in between only, and stay closed when you close them

Heating and water heating:

- **A command that fails no longer shows a wrong mode in Apple Home**, e.g. *Heat* although the heating was still in automatic mode. Applies to all thermostats and water heaters
- **Electric heaters with levels (*AtlanticElectricalHeater*) and own comfort and eco temperatures:** some temperatures between the two did nothing. Every temperature above the eco temperature now switches to comfort
- **Water heating (Atlantic Pass APC):** in eco mode, a new temperature changed the comfort temperature instead of the eco temperature shown
- **Heating zones (Atlantic Pass APC):** a temporary temperature changed elsewhere is shown right away
- **Water heater *AtlanticDomesticHotWaterProductionV2_SPLIT*:** absence and boost switched on elsewhere are shown without a restart
- **Exterior heating:** the switch in Apple Home follows the device, e.g. after using the remote control

Alarm and sensors:

- **Alarm systems with zones: an armed system is no longer shown as *Off*** when other zones are armed than the ones set for *Home*, *Night* and *Away*. It is now shown as *Home*
- **Water detectors of the type *HumiditySensor > WaterDetectionSensor*** never reported water. They now appear as a leak sensor instead of a contact sensor
- **CO2 sensors, smoke detectors (io) and window handles:** low battery is shown, for CO2 sensors and window handles also a fault
- **Light sensors in complete darkness and new water heaters** no longer write a warning (*illegal value*) to the log

Homebridge:

- **An unexpected error in one device no longer stops the whole child bridge.** The error is written to the log and the other devices keep working. No device that causes this is known, it is a precaution
- **Plugin settings: a choice from a list takes effect right away**, e.g. a device or the region of the Somfy account. Before, the page only showed the result after another click into the window

### Changed

- **Supported systems described more clearly:** the focus stays on Somfy TaHoma, compatible devices of other brands on the gateway and Rexel Energeasy Connect (local API) get [limited support](https://github.com/tplnet/homebridge-tahoma#supported-systems)
- **Cozytouch, Hi Kumo, Flexom and the Energeasy cloud:** README, settings and log no longer refer to version 2.x, which is not maintained any more. Support would be possible in theory, but needs somebody with such an account and devices who contributes and tests
- README: note about the local API with a Connexoon gateway

## 3.2.4-beta.6 (2026-12-25)

### Fixed

- **Roller shutters, awnings and blinds that stop somewhere else than requested no longer stay at "Opening" or "Closing".** Some motors do not follow a new position while they are closing and close completely, in the TaHoma app as well. Apple Home now shows where the device really is

## 3.2.4-beta.5 (2026-12-25)

### Fixed

- **Roller shutters, awnings and blinds: the slider no longer jumps back when you choose a new position during a movement.** The gateway reported the target of the movement before a little late, mainly with the Somfy cloud. Apple Home showed it for a moment, and the Homebridge UI even sent the old position again
- **Garage doors and gates: a door told to close while it is opening shows *Closing* right away.** Before, a late *open* of the movement before showed it as open until it was closed
- **Somfy cloud: short outages while devices are moving (*Somfy cloud not reachable (ECONNRESET)*).** The plugin used connections the server had probably just closed. It now opens a new one for each request

## 3.2.4-beta.4 (2026-12-25)

Only for the Somfy cloud; the local API is not affected.

### Fixed

- **Somfy cloud: garage doors, gates, lights and roller shutters no longer jump back to the old state right after a command.** The plugin took a normal step of every command (*NOT_TRANSMITTED*) for a failure and ignored its result. Devices without position feedback (RTS) did not follow at all

## 3.2.4-beta.3 (2026-12-25)

Apple Home shows the real state again when a command did not get through (roller shutters, awnings, lights), a gateway that is still starting no longer needs a restart of Homebridge, and an error in one device no longer stops the others. In addition fixes for devices without position feedback (RTS), heating and water heating; the maintainer has none of these devices, they are tested with simulated devices only.

### Added

- **Plugin settings: a TaHoma without Developer Mode is recognised.** The search shows the gateway and tells you that Developer Mode is probably switched off, instead of finding nothing. Tested with a simulated gateway only

### Fixed

- **Lights and switches no longer stay on in Apple Home when the command did not get through.** After a command that failed or timed out, Apple Home shows the state the gateway reports again. The same applies to the brightness
- **Roller shutters, awnings and blinds no longer stay at "Opening" or "Closing"** when a movement failed or timed out: the position where the device stopped is shown
- **An unexpected error in one device no longer stops the whole child bridge.** Before, the bridge restarted and all devices were unavailable for a moment. The error is now written to the log and the other devices keep working. No device that causes this is known, it is a precaution
- **Local API: a gateway that reports no devices, e.g. while it is starting, is asked again automatically.** Before, this needed a restart of Homebridge. With several gateways the accessories of the empty one were removed from Apple Home; now they stay
- **Roller shutters, awnings and blinds without position feedback (RTS) with a movement duration:** the position in Apple Home follows the movement, and a new position on the way is calculated from where the device is at that moment. Before, the direction and the time could be wrong. *My* while moving shows where the device stopped. The maintainer has no RTS device: tested with a simulated motor only, reports with a debug log are welcome
- **Blinds with *Driven by a roller shutter motor*** moved back in the wrong direction after a movement, e.g. nearly open after closing. They now move back by 2 % at positions in between only, and stay closed when you close them. Not tested with a real blind
- **Window handles:** low battery and fault are shown (not tested with a real device)
- **Light sensors in complete darkness and new water heaters** no longer write a warning (*illegal value*) to the log
- **Heating: a command that fails no longer shows a wrong mode in Apple Home.** Before, the mode changed to *Heat* or *Cool* although the heating was still in automatic mode. It now stays as it was. Applies to all thermostats and water heaters
- **Water heating (Atlantic Pass APC):** in eco mode, a new temperature changed the comfort temperature instead of the eco temperature shown
- **Heating zones (Atlantic Pass APC):** a temporary temperature changed elsewhere is shown right away
- **Water heater *AtlanticDomesticHotWaterProductionV2_SPLIT*:** absence and boost switched on elsewhere are shown. Before, this needed a restart
- **Exterior heating:** the switch in Apple Home follows the device, e.g. after using the remote control

### Changed

- **README and settings: limited support instead of "Somfy TaHoma only".** The focus stays on Somfy TaHoma. Compatible devices of other brands on the gateway and Rexel Energeasy Connect (local API) get limited support, the clouds of Cozytouch, Hi Kumo, Flexom and Energeasy remain unavailable in version 3

Technical: the gateway only sends changed states, so none followed; `Mapper.onNotFinished` restores what the gateway reports, a command replaced by a newer one is ignored. `Device.updateStates` also hands on changed states of the type object; new cases in `test/mappers.mjs` for Atlantic heaters, towel dryer, Pass APC, Somfy heating interface, water tank and exterior heating.

## 3.2.4-beta.2 (2026-12-25)

Small fixes for sensors, heating and alarm systems, found while writing automatic tests for these device types. The maintainer has none of these devices: the fixes are tested with simulated devices only. Roller shutters, awnings, garage doors, gates and lights are not changed.

### Fixed

- **Alarm systems with zones: an armed system is no longer shown as *Off* in Apple Home** when other zones are armed than the ones set for *Home*, *Night* and *Away* (e.g. A and B with the remote control). It is now shown as *Home*
- **Electric heaters with levels (*AtlanticElectricalHeater*) and own comfort and eco temperatures:** some temperatures between the two did nothing and logged *No target command*. Every temperature above the eco temperature now switches to comfort
- **Water detectors of the type *HumiditySensor > WaterDetectionSensor*** never reported water. They now appear as a leak sensor instead of a contact sensor
- **CO2 sensors:** low battery, fault and status are shown
- **Smoke detectors (io):** low battery of the sensor part is shown also for detectors that only report this state

### Changed

- README: note about the local API with a Connexoon gateway

Technical: new cases in `test/mappers.mjs` for sensors, Somfy thermostat, io heating valve, electric heater, water heater and alarm systems.

## 3.2.4-beta.1 (2026-12-25)

### Fixed

- **Plugin settings: a choice from a list takes effect right away**, e.g. a device or *Enter a name …* under *Settings for single devices*. Before, the page only showed the result after another click into the window. The same applied to the region of the Somfy account and the times of the low speed. Technical: `createDraw` in `homebridge-ui/public/dom.js` waits while the mouse button is pressed, but the list of a `<select>` belongs to the system and does not report the release

## 3.2.3 (2026-12-25)

New plugin settings with a guided connection and a card for each device. Garage doors, gates and roller shutters show their real state in Apple Home. Your configuration stays as it is. Tested as 3.2.3-beta.1 to rc.3 in a separate test Homebridge and in the maintainer's live system (24 devices: roller shutters, awnings, lights, garage door), and by a user with a Rexel Energeasy Connect V2; the changes for venetian blinds are not tested with a real blind yet.

### Added

- **Guided connection in the plugin settings.** For a new installation you choose between your home network (local API) and the Somfy cloud. With the local API the page searches for your gateway as soon as you confirm that Developer Mode is switched on, checks the token when you paste it and then lists your devices. The settings appear once your TaHoma is connected
- **Overview of an existing connection** in the *Connection* tab: whether the connection works, the gateways, the token or password (hidden, an eye button shows it) and the devices in Apple Home. With the local API the connection is tested when you open the tab, with the Somfy cloud only when you click *Test login*
- **A card for each device** (local API) with an icon and a switch that shows it in Apple Home or hides it. *Edit* opens the settings of the device. With more than eight devices the list is grouped by type
- **Devices that are not supported yet are marked** in the device list, with a link to report them on GitHub. The link only contains the device type, no names and no gateway PIN
- **Rexel Energeasy Connect (V2 or newer) works with the local API**, with [limited support](https://github.com/tplnet/homebridge-tahoma#rexel-energeasy-connect-limited-support): the maintainer has no such gateway. The Energeasy cloud is still not supported. Thanks to @Mehdib92 for testing it with a V2 gateway
- **A second home** (e.g. a holiday home with its own Somfy account) is added in the *Connection* tab and can be named there
- **A gateway with a new IP address** is recognised by its PIN when you search for gateways, and the new address can be taken over with a click

### Changed

- **New *Settings* tab instead of the long form.** You choose a device from a list instead of typing its name, and the page only shows the settings that fit it. Low speed at certain times, only certain TaHoma scenarios as switches and alarm zones can now be set there as well. Settings that only exist in the JSON config are kept
- Switching an existing configuration between local API and Somfy cloud shows a warning before you save, because Apple Home then sees all devices as new ones
- Somfy cloud: you choose the region of your account yourself, the page no longer sets Europe without asking. Existing configurations are not changed
- A rejected token is explained in plain words instead of *Error 401*
- The page uses the accent colour of your Homebridge theme, also in the dark theme

### Fixed

- **Garage doors and gates no longer stay at "Opening" or "Closing" in Apple Home** when a movement was aborted, timed out or was stopped with the remote control. A door that stopped on the way while closing is shown as *Stopped* about 10 seconds after its last movement, never as closed. A door stopped while opening is shown as *Open*
- **A roller shutter that is fully closed no longer stays at 1 % in Apple Home.** This affected motors that report the end position slightly off (e.g. 99 %) and do not report their target position, for example Profalux Zigbee shutters. They are now shown as closed or fully open if the difference is 3 % at most, also after using the remote control. The same applies to awnings and pergolas. Thanks to @Mehdib92 for the report, the analysis and the test (#17)
- **An empty device list no longer removes accessories.** If the gateway answered without any device, accessories could be removed from Apple Home when there were only one or two of them. Now nothing is removed and the log says so (*"Safety stop: the gateway reported no devices …"*)
- **Scenes with position and slat angle of a venetian blind:** both values are now sent together. Before, the plugin sent two commands half a second apart and some motors stopped. Not tested with a real blind yet (reported in dubocr/homebridge-tahoma#541)
- **"Reverse" now works for venetian blinds without position feedback (RTS).** If you set it for such a blind (or for its device type), the blind now moves the other way round – check the setting after the update. Not tested with a real blind yet (reported in dubocr/homebridge-tahoma#495)

### Security

- **The gateway PIN is no longer written to the log completely**, only its last four digits (`****-****-9012`), because logs are often copied into public issues. With the *Debug log* for all devices the complete PIN is shown; please black it out before you post such a log

Technical details are in the sections of the release candidates and betas below.

## 3.2.3-rc.3 (2026-12-24)

### Changed

- **Token and password always have a field in the *Connection* tab**, also when the connection works. They are hidden behind dots, the eye button shows them, and a new token is checked as soon as you paste it. A token the gateway does not accept is no longer shown in plain text
- **A long device list is grouped by type:** with more than eight devices the *Connection* tab shows e.g. *Roller shutters – 16 devices, 1 hidden*, and a click opens the group

### Security

- **The gateway PIN is no longer written to the log completely**, only its last four digits (`****-****-9012`), because logs are often copied into public issues. With the *Debug log* for all devices the complete PIN is shown; please black it out before you post such a log. Technical: `src/logPin.ts`, new test `test/log-pin.mjs`

## 3.2.3-rc.2 (2026-12-24)

### Fixed

- **A roller shutter that is fully closed no longer stays at 1 % in Apple Home.** Some motors report the end position slightly off (e.g. 99 % closed) and do not report their target position, for example Profalux Zigbee shutters. Apple Home then showed them as opening, and as 1 % open after a restart. They are now shown as closed (or fully open) if the difference is 3 % at most, also after using the remote control. Other positions are shown as you chose them in Apple Home, even if the motor reports a slightly different value. The same applies to awnings, pergolas and other devices without a target position; devices that report it (most Somfy io motors) are shown as before. Technical: `updateIdlePosition` in `RollerShutter.ts`, new cases in `test/mappers.mjs` (#17)

## 3.2.3-rc.1 (2026-12-23)

New plugin settings with a guided connection and a card for each device, and garage doors and gates that show their real state in Apple Home. Your configuration stays as it is. Release candidate with the same code as beta.7, tested as 3.2.3-beta.1 to beta.7 in a separate test Homebridge with a real TaHoma (24 devices: roller shutters, awnings, lights, garage door), except the changes for venetian blinds.

### Added

- **Guided connection in the plugin settings.** For a new installation you choose between your home network (local API) and the Somfy cloud. With the local API the page searches for your gateway as soon as you confirm that Developer Mode is switched on, checks the token when you paste it and then lists your devices. The settings appear once your TaHoma is connected
- **Overview of an existing connection** in the *Connection* tab: whether the connection works, the gateways and the devices in Apple Home. With the local API the connection is tested when you open the tab, with the Somfy cloud only when you click *Test login*
- **A card for each device** (local API) with an icon and a switch that shows it in Apple Home or hides it. *Edit* opens the settings of the device
- **Devices that are not supported yet are marked** in the device list, with a link to report them on GitHub. The link only contains the device type, no names and no gateway PIN
- **A second home** (e.g. a holiday home with its own Somfy account) is added in the *Connection* tab and can be named there
- **A gateway with a new IP address** is recognised by its PIN when you search for gateways, and the new address can be taken over with a click

### Changed

- **New *Settings* tab instead of the long form.** You choose a device from a list instead of typing its name, and the page only shows the settings that fit it. Low speed at certain times, only certain TaHoma scenarios as switches and alarm zones can now be set there as well. Settings that only exist in the JSON config are kept
- Switching an existing configuration between local API and Somfy cloud shows a warning before you save, because Apple Home then sees all devices as new ones
- Somfy cloud: you choose the region of your account yourself, the page no longer sets Europe without asking. Existing configurations are not changed
- A rejected token is explained in plain words instead of *Error 401*
- The page uses the accent colour of your Homebridge theme, also in the dark theme

### Fixed

- **Garage doors and gates no longer stay at "Opening" or "Closing" in Apple Home** when a movement was aborted, timed out or was stopped with the remote control. A door that stopped on the way while closing is shown as *Stopped* about 10 seconds after its last movement, never as closed. A door stopped while opening is shown as *Open*
- **An empty device list no longer removes accessories.** If the gateway answered without any device, accessories could be removed from Apple Home when there were only one or two of them. Now nothing is removed and the log says so (*"Safety stop: the gateway reported no devices …"*)
- **Scenes with position and slat angle of a venetian blind:** both values are now sent together. Before, the plugin sent two commands half a second apart and some motors stopped. Not tested with a real blind yet (reported in dubocr/homebridge-tahoma#541)
- **"Reverse" now works for venetian blinds without position feedback (RTS).** If you set it for such a blind (or for its device type), the blind now moves the other way round – check the setting after the update. Not tested with a real blind yet (reported in dubocr/homebridge-tahoma#495)

Technical details are in the beta sections below.

## 3.2.3-beta.7 (2026-12-23)

### Changed

- **Plugin settings on a new installation:** the page only shows *Connect your TaHoma* at first. The tabs *Connection* and *Settings* appear as soon as the TaHoma is connected (token accepted or *Test login* successful), because the settings have no effect without it. The same applies to a second home that is not connected yet
- **No misleading message about a Somfy account:** the page no longer asks for its e-mail address and password before you have chosen between your home network and the Somfy cloud. A second home without a connection is called *not connected yet* in the message

## 3.2.3-beta.6 (2026-12-23)

### Fixed

- **A garage door stopped with its remote control is shown as *Stopped* in Apple Home.** Before, *Closing* stayed until the next movement: the gateway reports the command as completed in this case and only sends the new position. About 10 seconds after the last movement, the door is now shown as stopped (never as closed). If you then open or close it with the remote control, this is shown as well. A door that does not report its position is shown as open again after a minute. The same applies to gates. Technical: `settle` in `GarageDoor.ts`, new cases in `test/mappers.mjs` based on the log of a real door

## 3.2.3-beta.5 (2026-12-23)

### Changed

- **New *Settings* tab in the plugin settings.** It replaces the long form and looks like the *Connection* tab. Your configuration stays as it is, including settings that only exist in the JSON config
  - **Settings for single devices:** choose the device from a list instead of typing its name. The page only shows the settings that fit the kind of device, and says in one line what is changed. If a setting comes from an entry for the whole device type, this is shown too
  - **Low speed at certain times** (e.g. 22:00 to 07:00), **only certain TaHoma scenarios** as switches and **alarm zones** can now be chosen on the page. The first two were only possible in the JSON config before
  - **Hidden devices** are a list of names, for a type with the number of devices it hides
  - Gateway, token and Somfy account are only in the *Connection* tab
- **Device list in the *Connection* tab:** a card with an icon for each device and a switch instead of a tick. *Edit* opens the settings of the device
- Both tabs use the accent colour of your Homebridge theme, also in the dark theme

Technical: `homebridge-ui/public/settings.js`, `options.js` and `dom.js`; the page no longer uses `createForm`. New cases in `test/settings-page.mjs`. The log now calls the entries *Settings for single devices (devicesConfig)*.

## 3.2.3-beta.4 (2026-12-23)

### Fixed

- **Scenes with position and slat angle of a venetian blind.** When a scene fully opened or closed a blind and also set the slat angle, the plugin sent two commands half a second apart, the first one still with the old angle; some motors then stopped. Both values are now sent together. Fully opening or closing such a blind starts about 0.1 seconds later than before. Not tested with a real blind yet. Technical: `VenetianBlind.ts` collects position and angle (`requestTarget`); reported in dubocr/homebridge-tahoma#541
- **"Reverse" now works for venetian blinds without position feedback (RTS).** The setting had no effect on them: open and close stayed swapped. If you set `reverse` for such a blind (or for its device type), it now moves the other way round – check the setting after the update. Reported in dubocr/homebridge-tahoma#495
- **Plugin settings, *Add another gateway*:** the page no longer offers the Somfy cloud there. All gateways of a home use the same access: with the local API each one is added with its own token, a Somfy account already includes all gateways. The page now only shows the search, the token of the new gateway and the devices
- **Plugin settings, *Add a second home*:** the new home is listed as *not connected yet* until you have chosen between your home network and the Somfy cloud. Before, it was called *Somfy cloud (Europe)* right away
- **Plugin settings, Somfy cloud:** you choose the region of your account yourself (Europe, Australia or North America). Before, the *Connection* tab set Europe without asking. Existing configurations are not changed

New cases in `test/mappers.mjs` for the venetian blinds. `test/low-speed.mjs` no longer fails in the last minute of an hour.

## 3.2.3-beta.3 (2026-12-23)

### Fixed

- **An empty device list no longer removes accessories.** If the gateway answered without any device, accessories could be removed from Apple Home when there were only one or two of them (the safety stop for missing devices needed at least three). Now nothing is removed and the log says so (*"Safety stop: the gateway reported no devices …"*); devices hidden on purpose are still removed. Suggested in the Homebridge verification review

### Changed

- README: badge "verified by Homebridge" – the plugin is a verified Homebridge plugin since 2026-12-23

## 3.2.3-beta.2 (2026-12-23)

### Added

- **New *Connection* tab in the plugin settings: guided connection and overview.** It replaces the previous tab and opens first. For a new configuration you choose between your home network (local API) and the Somfy cloud. With the local API the page searches for your gateway as soon as you confirm that Developer Mode is switched on, checks the token when you paste it and then lists your devices to tick. An existing configuration opens with an overview: whether the connection works, the gateways and the devices in Apple Home. Your configuration stays as it is. A line from TaHoma over Homebridge to Apple Home shows how far you are. Technical: `homebridge-ui/public/connection.js`
- **A second home** (e.g. a holiday home with its own Somfy account) is added in the *Connection* tab and can be named there
- **A gateway with a new IP address** is recognised by its PIN when you search for gateways, and the new address can be taken over with a click
- **Devices that are not supported yet are marked in the device list.** Until now, a device type the plugin does not know was listed like all others, although it has no function in Apple Home. It is now marked *Not supported yet* and counted separately, with a link to report it on GitHub; the link only contains the device type, no names and no gateway PIN. Technical: `src/mapperFiles.ts`, `supported` in the result of the connection test

### Changed

- With the local API the *Connection* tab tests a configured gateway when it is opened. With the Somfy cloud it still logs in only when you click
- Switching an existing configuration between local API and Somfy cloud shows a warning before you save, because Apple Home then sees all devices as new ones. The token or password of one access is never used for the other
- A rejected token is explained in plain words instead of *Error 401*

## 3.2.3-beta.1 (2026-12-23)

### Fixed

- **Garage doors and gates no longer stay at "Opening" or "Closing" in Apple Home after a command that did not finish.** When a movement was aborted, timed out or was not sent, and the door had not moved, Apple Home kept showing "Closing" for an open door (or "Opening" for a closed one) until its next movement. It now shows the state the gateway reports; a door that stopped on the way is shown as stopped, never as closed. The same applies to the pedestrian position of gates, and to closing and opening again right away. Technical: the gateway only sends changed states, so none followed; `GarageDoor.ts` restored only the target, not for an open door (`TargetDoorState.OPEN` is 0) and not after `TIMED_OUT` / `NOT_TRANSMITTED`. New cases in `test/mappers.mjs`

## 3.2.2 (2026-12-23)

Correct status in Apple Home while another device moves, plus a code check of the whole plugin. Nothing changes in your configuration. Tested as 3.2.2-beta.1 to beta.3 in the maintainer's system (start-up, a roller shutter moved by remote control while another one was moved from Apple Home, more than 24 hours of normal use).

### Fixed

- **Position shown in Apple Home while another device moves.** A device that had not received a command from Apple Home since the start counted as busy whenever any other device of the gateway was moving. Changes made with a remote control or the TaHoma app were then not shown as the new target position in Apple Home
- Stopping a scenario or a movement no longer sends a cancel request without an execution ID when nothing was started

### Changed

- Nothing else changes in Apple Home, the settings or the log. Technical: `npm run lint` checks all of `src/` (before only the files directly in `src/`) and its findings are cleaned up; the whole plugin is type-checked without implicit `any` (`noImplicitAny`); new test `test/mappers.mjs` runs the mappers of the common device types with the real HAP library; mapper selection in `src/mapperLoader.ts`; `configureAccessory` no longer `async`. See the beta sections below for details

## 3.2.2-beta.3 (2026-12-22)

### Changed

- Nothing changes in Apple Home, the settings or the log. Technical: the whole plugin is now type-checked without implicit `any` (`noImplicitAny` in `tsconfig.json`; replaces `tsconfig.strict.json` of beta.2). The device mappers have types for state values (`StateValue`), values from Apple Home (`CharacteristicValue`, positions and angles as `number`) and their settings (`DeviceConfig`); `debounce()` is generic. The compiled code is the same as before, apart from two timers that now start as `null` instead of `undefined`

## 3.2.2-beta.2 (2026-12-22)

### Fixed

- **Position shown in Apple Home while another device moves.** A device that had not received a command from Apple Home since the start counted as busy whenever any other device of the gateway was moving. Changes made with a remote control or the TaHoma app were then not shown as the new target position in Apple Home. Technical: `isIdle` asked the client for *any* execution when the device had no execution ID yet
- Stopping a scenario or a movement no longer sends a cancel request without an execution ID (`DELETE /exec/current/setup/undefined`) when nothing was started

### Changed

- Nothing else changes in Apple Home, the settings or the log. Technical: new test `test/mappers.mjs` – runs the mappers of the common device types (roller shutter, awning, garage door, gate with pedestrian position, light, dimmer, switch, venetian blind) with the real HAP library and checks the service shown in Apple Home and the commands sent; mapper selection moved to `src/mapperLoader.ts`; the core files (`src/*.ts`, `src/overkiz/`) are type-checked without implicit `any` (`tsconfig.strict.json`, part of `npm run lint`); `configureAccessory` no longer `async`

## 3.2.2-beta.1 (2026-12-22)

### Changed

- Nothing changes in Apple Home, the settings or the log. Technical: `npm run lint` now checks all of `src/` – before, only the files directly in `src/` were checked, not the device mappers (`src/mappers/`) and the Overkiz client (`src/overkiz/`). The findings there are cleaned up (unused imports and parameters, quotes, line length, a doubled assignment, `!=` written out); the compiled code does the same as before

## 3.2.1 (2026-12-19)

Fixes from the Homebridge verification review: more robust start-up and status updates. Nothing changes in your configuration. Tested as 3.2.1-beta.1 in the maintainer's system (start-up, roller shutters, garage door, lights).

### Fixed

- **A device type without its own mapper no longer stops the devices after it from being set up.** Such a device (e.g. a type that is new to the plugin) now gets the generic mapper as intended; before, setting it up failed ("mapper is not a constructor") and all devices after it were missing in Apple Home. If setting up a single device fails for another reason, the log names it and the other devices are still set up
- **Device states no longer stop updating after a rejected session.** When the gateway or the Somfy cloud rejected the session and the first new attempt failed as well, the plugin stopped asking for events, so Apple Home showed old states until the next command or restart. It now keeps trying (with increasing pauses) until it is connected again
- **Errors of this plugin stay with this plugin.** The plugin no longer installs process-wide handlers for unhandled errors, which also caught errors of other plugins in the same Homebridge process. Commands sent in the background (stop after a movement time, follow-up commands of blinds on roller shutters and of heating systems) now handle their own errors, which are logged as before. Technical: lint rule `@typescript-eslint/no-floating-promises`, new test `test/reconnect.mjs`, a device type without a mapper in the simulated gateway

## 3.2.1-beta.1 (2026-12-19)

Fixes from the Homebridge verification review.

### Fixed

- **A device type without its own mapper no longer stops the devices after it from being set up.** Such a device (e.g. a type that is new to the plugin) now gets the generic mapper as intended; before, setting it up failed ("mapper is not a constructor") and all devices after it were missing in Apple Home. If setting up a single device fails for another reason, the log names it and the other devices are still set up
- **Device states no longer stop updating after a rejected session.** When the gateway or the Somfy cloud rejected the session and the first new attempt failed as well, the plugin stopped asking for events, so Apple Home showed old states until the next command or restart. It now keeps trying (with increasing pauses) until it is connected again
- **Errors of this plugin stay with this plugin.** The plugin no longer installs process-wide handlers for unhandled errors, which also caught errors of other plugins in the same Homebridge process. Commands sent in the background (stop after a movement time, follow-up commands of blinds on roller shutters and of heating systems) now handle their own errors, which are logged as before. Technical: lint rule `@typescript-eslint/no-floating-promises`, new test `test/reconnect.mjs`, a device type without a mapper in the simulated gateway

## 3.2.0 (2026-12-14)

Version 3.2 is about security: the **token and password are no longer stored in plain text** in `config.json`, the **connection is bound to your gateway** also when it is given by its IP address, and the build and release chain is hardened. Your configuration and accessories stay as they are; the plugin settings encrypt the token or password the next time you save them. Tested as 3.2.0-beta.1 to beta.3 in a separate test Homebridge and in the maintainer's live system; see the beta sections below for all details.

### Security

- **Token and password no longer in plain text in `config.json`.** The plugin settings now save the password (Somfy cloud) and the tokens (local API, also of *Additional gateways*) encrypted as `"enc:v1:…"`, with a random key of your installation in the file `tahoma-secret.key` in the Homebridge storage directory (created on the first save). In the settings form you enter them as before, the eye symbol still shows them in plain text. Plain values entered in the JSON config keep working and are encrypted the next time you save in the plugin settings. A copy or screenshot of `config.json` no longer reveals them; a Homebridge backup contains the key file, so a restored backup keeps working. Without the key file (e.g. a new installation with only `config.json`) the log says so (*"… (e.g. a new installation). Enter it again in the plugin settings – the plugin does nothing until the configuration is fixed."*), the settings form shows the field empty and the password / token has to be entered again. **Going back to a version before 3.2:** enter the token or password again in the plugin settings afterwards. Technical: AES-256-GCM, IV derived from the value (the same value always gives the same text); `src/secret.ts`, settings page via `/conceal` and `/reveal` of its server part
- **Connection bound to your gateway also with an IP address.** With the gateway given by its PIN the plugin already checked that the gateway certificate belongs to exactly this gateway; with an IP address (recommended) any gateway certificate of Overkiz was accepted. The new option *Gateway PIN* (`gatewayPin`, and `pin` for *Additional gateways*) binds the connection to the gateway with this PIN. The *Connection* tab fills it in: *Use as gateway* / *Add as further gateway* take the PIN found in the network, and a successful *Test connection* adds the PIN the gateway reports (save to apply). If another device answers, the log says so: *"The device answering is not the configured gateway … – if you replaced the gateway, search for it again in the plugin settings"*. The log names the gateway as "Connected to gateway <PIN> at <IP>" also with an IP address
- **Key file restricted to the Homebridge user:** if `tahoma-secret.key` can be read by other users (e.g. after restoring a backup or copying it), the plugin makes it readable only by the Homebridge user again and logs a warning
- **Build and release chain:** GitHub Actions pinned to commits, read-only workflow permissions by default, `npm audit signatures` in the compatibility check and before every release (also listed under "Checked for this release"), CodeQL code analysis and OpenSSF Scorecard (badges and a description under *Compatibility and security* in the README), write permissions only in the jobs that need them, npm pinned in the release workflow, development dependencies updated (`cross-spawn`, `minimatch`; not part of the plugin)

## 3.2.0-beta.3 (2026-12-13)

### Security

- **Connection bound to your gateway also with an IP address.** With the gateway given by its PIN the plugin already checked that the gateway certificate belongs to exactly this gateway; with an IP address (recommended) any gateway certificate of Overkiz was accepted. The new option *Gateway PIN* (`gatewayPin`, and `pin` for *Additional gateways*) binds the connection to the gateway with this PIN. The *Connection* tab fills it in: *Use as gateway* / *Add as further gateway* take the PIN found in the network, and a successful *Test connection* adds the PIN the gateway reports (save to apply). If another device answers, the log says so: *"The device answering is not the configured gateway … – if you replaced the gateway, search for it again in the plugin settings"*. The log names the gateway as "Connected to gateway <PIN> at <IP>" also with an IP address
- **Build and release chain:** GitHub Actions pinned to commits, read-only workflow permissions by default, `npm audit signatures` in the compatibility check and before every release (also listed under "Checked for this release"), CodeQL code analysis and OpenSSF Scorecard (badges in the README)
- **Key file restricted to the Homebridge user:** if `tahoma-secret.key` can be read by other users (e.g. after restoring a backup or copying it), the plugin makes it readable only by the Homebridge user again and logs a warning

## 3.2.0-beta.2 (2026-12-13)

### Changed

- Log: clearer message when the password / token cannot be read (key file missing or from another installation): *"… (e.g. a new installation). Enter it again in the plugin settings – the plugin does nothing until the configuration is fixed."*
- README: the encryption of token and password listed under *Compatibility and security*

## 3.2.0-beta.1 (2026-12-13)

### Changed

- **Token and password no longer in plain text in `config.json`.** The plugin settings now save the password (Somfy cloud) and the tokens (local API, also of *Additional gateways*) encrypted as `"enc:v1:…"`, with a random key of your installation in the file `tahoma-secret.key` in the Homebridge storage directory (created on the first save). In the settings form you enter them as before, the eye symbol still shows them in plain text. Plain values entered in the JSON config keep working and are encrypted the next time you save in the plugin settings. A copy or screenshot of `config.json` no longer reveals them; a Homebridge backup contains the key file, so a restored backup keeps working. Without the key file (e.g. a new installation with only `config.json`) the log says so and the password / token has to be entered again. **Going back to a version before 3.2:** enter the token or password again in the plugin settings afterwards. Technical: AES-256-GCM, IV derived from the value (the same value always gives the same text); `src/secret.ts`, settings page via `/conceal` and `/reveal` of its server part

## 3.1.1 (2026-12-08)

Fixes for the settings page of version 3.1. Tested as 3.1.1-beta.1 and beta.2 in a separate test Homebridge.

### Fixed

- **Settings page: removing the last entry of a list is saved again.** Removing the only entry under *Device specific config* (or the last additional gateway) disappeared from the form, but stayed in the configuration after saving. The same applied to the settings of a removed configuration when another one moved up in its place. Technical: the Homebridge UI copies the configuration it gets from a settings page over the old one, so keys that were removed stayed; the settings page now sends them as removed
- **A device name or type can no longer be entered twice under *Device specific config*.** Only one of the entries applied (the last one), without notice. The settings page now blocks saving and names the duplicate; a configuration that already contains one (e.g. edited in the JSON config) logs a warning at startup
- Settings page: the empty entry the form adds to *Device specific config* is no longer saved (an entry without device name had no effect)

## 3.1.1-beta.2 (2026-12-08)

### Fixed

- **A device name or type can no longer be entered twice under *Device specific config*.** Only one of the entries applied (the last one), without notice. The settings page now blocks saving and names the duplicate; a configuration that already contains one (e.g. edited in the JSON config) logs a warning at startup

## 3.1.1-beta.1 (2026-12-08)

### Fixed

- **Settings page: removing the last entry of a list is saved again.** Removing the only entry under *Device specific config* (or the last additional gateway) disappeared from the form, but stayed in the configuration after saving. The same applied to the settings of a removed configuration when another one moved up in its place. Technical: the Homebridge UI copies the configuration it gets from a settings page over the old one, so keys that were removed stayed; the settings page now sends them as removed
- Settings page: the empty entry the form adds to *Device specific config* is no longer saved (an entry without device name had no effect)

## 3.1.0 (2026-12-08)

Version 3.1 supports the **TaHoma 2.8 update with up to three gateways** in one installation and a **second home** (e.g. a holiday home), and brings a settings page that finds your gateway, tests the connection and lets you choose the devices for Apple Home. Your configuration and accessories stay as they are. Tested as 3.1.0-beta.1 to beta.6 and 3.1.0-rc.1 to rc.3 in a separate test Homebridge and in the maintainer's live system; see the beta sections below for all details.

### Added

- **Several gateways in one configuration** (local API, TaHoma 2.8: up to three): add the further ones under *Additional gateways* (`additionalGateways`, each with `gateway` and `token`) – all devices appear in one bridge. Commands go to the gateway of each device, a device reported by several gateways appears once, and if one gateway does not answer its devices are kept while the others keep working. With the Somfy cloud nothing is needed: the account already includes all gateways
- **Several configurations in the plugin settings**, e.g. for a second home with its own Somfy account via the cloud: *Add configuration*, a selection and *Remove this configuration* above the tabs; run each configuration as its own child bridge and pair it with the other home in the Home app
- **Settings page with a *Connection* tab:** searches your network for TaHoma gateways (use one as the gateway or add it as a further one), tests every gateway of a configuration before you save, and – with the local API – lists the devices with a tick per device to choose which appear in Apple Home. With the Somfy cloud the test only logs in and out and pauses after a rejected login, so that the account is not locked
- README: section *Several gateways and homes*

### Changed

- The settings form is drawn by the plugin's settings page (same fields and sections as before); saving is blocked while a configuration misses its name, gateway / account or token / password
- Log: with several gateways the messages name the gateway (e.g. "Connected to gateway 1234-5678-9012 at 192.168.1.10"); a wrong token is reported right away and once as "Token rejected by gateway …", without a "Connected" before it
- New runtime dependency `@homebridge/plugin-ui-utils` (Homebridge's library for plugin settings pages, no further dependencies)
- Package description shorter (shown when installing the plugin); the credits to dubocr/homebridge-tahoma stay in the README and NOTICE

### Fixed

- Compatibility with Homebridge 2.5.1: built against its type definitions, three heating mappers and the custom characteristics would have loaded the `homebridge` package at runtime (plugins must use `api.hap`). They now take `Perms` and `Formats` from `api.hap`; checked with Homebridge 2.5.1
- **Low speed for more roller shutters** ([#10](https://github.com/tplnet/homebridge-tahoma/issues/10)): `lowSpeed` now works with every roller shutter that offers the silent low speed ("discreet" in the TaHoma app), e.g. `PositionableTiltedRollerShutter` – before, it only worked with the widget `PositionableRollerShutterWithLowSpeedManagement` and was ignored silently for the others. A roller shutter without low speed moves at normal speed and the log shows a warning at startup. Technical: the command `setClosureAndLinearSpeed` is used when the device offers it; with `PositionableRollerShutterWithLowSpeedManagement` the other roller shutter settings (e.g. `reverse`) now apply as well

## 3.1.0-beta.6 (2026-11-30)

### Added

- *Connection* tab: **choose which devices appear in Apple Home** – after a connection test (local API) the device list has a tick per device. Unticking a device adds it to *Hidden devices and scenarios*, ticking it again removes it (also from an entry with several names); devices hidden by a type or protocol are shown as such. The summary counts the devices that will appear and the hidden ones. A note explains that a hidden device is removed from Apple Home with its room, scenes and automations

## 3.1.0-beta.5 (2026-11-30)

### Fixed

- Plugin settings: a configuration with empty required fields could be saved (the form is drawn by the settings page since beta.4). Saving is now blocked while a configuration misses its name, gateway / account or token / password (also an additional gateway without token); a note above the tabs says what is missing

## 3.1.0-beta.4 (2026-11-30)

### Fixed

- Plugin settings with several configurations: after saving and reopening, only one configuration was shown, and a configuration added with *Add configuration* took over the gateway and token of the previous one. The settings page now draws the form itself for the configuration selected above the tabs (a fresh form each time), so all configurations stay visible and keep their own values; the plugin is no longer `singular`
- Log: with a wrong token only the message "Token rejected by gateway …" appears, without the additional raw error line

### Changed

- README: new section *Several gateways and homes* and a note at the top – version 3.1 supports the TaHoma 2.8 update with up to three gateways and a second home (e.g. a holiday home)
- Settings and documentation: a second configuration is explained with the typical case – a second home (e.g. a holiday home with its own Somfy account via the cloud), paired with the other home in the Home app

## 3.1.0-beta.3 (2026-11-28)

### Added

- Plugin settings: **several configurations in the settings page again** (e.g. two separate Somfy accounts). Above the tabs: *Add configuration*, a selection of the configurations and *Remove this configuration*; the form and the *Connection* tab show the selected one. A configuration added in the JSON editor appears there as well

### Changed

- Log with several gateways: connection, outage, recovery and a rejected token name the gateway (with the PIN, e.g. "Connected to gateway 1234-5678-9012 at 192.168.1.10")
- A wrong token is reported right away as "Token rejected by gateway …" – before, the plugin first reported "Connected" (the gateway answers the version request without a valid token). The message appears once instead of on every request

## 3.1.0-beta.2 (2026-11-28)

### Added

- **Several gateways in one configuration** (local API): since TaHoma 2.8 an installation can use up to three gateways. Add the further ones under *Additional gateways* (`additionalGateways`, each with `gateway` and `token`); all devices appear in the same bridge. Commands go to the gateway of each device, a device reported by several gateways appears once, and if one gateway does not answer its devices are kept (nothing is removed) while the others keep working. Existing configurations and accessories are unchanged
- *Connection* tab: tests all gateways of the configuration and shows the result per gateway; a gateway found in the network can be used as the gateway or added as a further one

### Fixed

- Homebridge UI: the *Settings* tab was empty in beta.1. The plugin settings now manage one configuration (`singular`), like most plugins – the Homebridge UI shows the form next to a custom page only then. Two separate Somfy accounts: add the second configuration in the JSON editor (see the documentation)

## 3.1.0-beta.1 (2026-11-28)

### Added

- **Settings page with a Connection tab** (Homebridge UI): searches your network for TaHoma gateways with Developer Mode and sets the chosen one (IP address or PIN) in the configuration, and tests the connection before you save – with the local API it also shows the API version and the devices the plugin will add to Apple Home. With the Somfy cloud it tests the login only (logs in and out again) and pauses after a rejected login, so that the account is not locked. The usual settings form is the first tab, unchanged
- New runtime dependency `@homebridge/plugin-ui-utils` (Homebridge's library for plugin settings pages, no further dependencies)

## 3.0.3 (2026-11-24)

Tested as 3.0.3-beta.1 and beta.2 in a separate test Homebridge.

### Changed

- **Hidden devices and scenarios:** an entry with several names separated by commas, with or without quotes (e.g. `"Garage", "Flur"`), now hides each of them – before, it only matched a device with exactly that text. The settings form explains that each name gets its own entry. The same applies to a list of scenario names in `exposeScenarios`
- Documentation: after deleting a configuration or its child bridge, remove its devices with *Remove Bridge Accessories* in the Homebridge settings
- README, Privacy: all Somfy cloud server addresses listed per region (Europe, Australia, North America), with a link to the code where they are fixed
- npm keywords: `somfy-tahoma`, `overkiz`, `apple-home`

### Fixed

- **Hidden devices and scenarios:** devices hidden on purpose are removed from Apple Home even when they are many. Before, hiding more than half of the devices triggered the safety stop ("no longer reported by the gateway"), so they stayed. The safety stop still protects against devices that suddenly disappear from the gateway

## 3.0.3-beta.2 (2026-11-24)

### Fixed

- **Hidden devices and scenarios:** devices hidden with `exclude` (or scenarios left out of an `exposeScenarios` list) are removed from Apple Home again, even when they are many. Before, hiding more than half of the devices triggered the safety stop ("no longer reported by the gateway"), so they stayed. The safety stop still protects against devices that suddenly disappear from the gateway

## 3.0.3-beta.1 (2026-11-24)

### Changed

- **Hidden devices and scenarios:** an entry with several names separated by commas, with or without quotes (e.g. `"io", "rts"`), now hides each of them – before, it only matched a device with exactly that text. The settings form explains that each name gets its own entry. The same applies to a list of scenario names in `exposeScenarios`
- Documentation: after deleting a configuration or its child bridge, remove its devices with *Remove Bridge Accessories* in the Homebridge settings
- README, Privacy: all Somfy cloud server addresses listed per region (Europe, Australia, North America), with a link to the code where they are fixed
- npm keywords: `somfy-tahoma`, `overkiz`, `apple-home`

## 3.0.2 (2026-11-23)

No change in Apple Home or in the settings form. README and package description: the plugin is now an independent project based on dubocr/homebridge-tahoma (credits and license unchanged).

## 3.0.1 (2026-11-23)

No change in Apple Home or in the settings form – preparation for the "Verified by Homebridge" check.

### Changed

- Settings schema: required fields (name, service, user, password) are listed at object level as JSON Schema expects, instead of `"required": true` on each field
- `package.json` keyword `supports-hap`: the plugin publishes its accessories via HAP (Apple Home)
- Security policy: vulnerabilities in the built-in API client are reported in this repository; `@tplnet/overkiz-client` and `homebridge-tahoma-local` are archived

## 3.0.0 (2026-11-23)

Version 3 concentrates on **Somfy TaHoma** – the only system the maintainer can test – and brings the API client into the plugin. Your accessories keep their IDs: rooms, scenes and automations in Apple Home stay as they are (checked with a real installation of 24 accessories). Tested as 3.0.0-beta.2, see the beta sections below for all details.

### Changed

- **Somfy TaHoma only:** local API and Somfy cloud (Europe, Australia, North America). Atlantic / Thermor / Sauter Cozytouch, Hitachi Hi Kumo, Flexom and Rexel Energeasy are no longer supported – stay on version 2.x for them. With one of these services the plugin logs an error and does nothing, so the accessories are kept for a downgrade
- **API client built in:** `@tplnet/overkiz-client` is no longer needed; 4 instead of about 50 runtime packages
- Clearer log messages: wrong token, TLS problems, gateway or Somfy cloud not reachable – an outage is logged once as a warning (details only in the debug log) and the recovery once as info; rejected cloud login with the time of the next attempt
- Readable command labels also with the local API (e.g. "Bad - Close 100% - Apple Home"), always English
- `gateway` and `token` are accepted as aliases for `user` and `password` (local API)
- README: short explanation of what Homebridge is

### Added

- **Safety stops for your accessories:** nothing is created or removed if no cached accessory matches a device of the gateway, and accessories are kept if more than half would disappear at once
- Tests with a simulated gateway (commands, position tolerance, outage and recovery) and a simulated Somfy cloud (login, expired session, rate limit), and a test that accessory IDs are identical to version 2

### Fixed

- Somfy cloud: several requests hitting an expired session at the same time caused several logins – now only one
- Errors reported to Apple Home use the proper HAP status

### Removed

- Hitachi heat pumps (Hi Kumo) and Honeywell evohome device types, the undocumented `proxy` option, French command labels and the setup location request (cloud)

## 3.0.0-beta.2 (2026-11-23)

### Fixed

- Accessory IDs: the check whether a device ID of the gateway is already a UUID is now exactly the one of version 2. For an ID that only looks like a UUID, beta.1 would have calculated a different accessory ID. A new test compares the IDs with version 2 (210 cases)

### Added

- **Safety stop for your accessories:** if none of the cached accessories matches a device of the gateway (e.g. after a switch between Somfy cloud and local API), the plugin creates and removes nothing and logs what to do – rooms, scenes and automations in Apple Home stay as they are
- If more than half of the accessories would disappear at once, they are kept and listed in the log instead of being removed. Single devices removed in the TaHoma app are still removed (with a log line naming them)

## 3.0.0-beta.1 (2026-11-19)

### Changed

- **Somfy TaHoma only:** version 3 supports the local API and the Somfy cloud (Europe, Australia, North America). Atlantic / Thermor / Sauter Cozytouch, Hitachi Hi Kumo, Flexom and Rexel Energeasy are no longer supported – they could not be tested. With one of these services the plugin logs an error and does nothing, so the accessories stay cached for a downgrade to 2.x
- Settings form: only the Somfy services can be selected; README and package description updated

- **API client built in:** `@tplnet/overkiz-client` is no longer needed. The new client is based on the lean client of `homebridge-tahoma-local` (Node.js built-ins instead of axios, bonjour and uuid) plus the Somfy cloud: 4 instead of about 50 runtime packages. Accessory IDs are unchanged, your accessories, rooms and automations are kept
- Clearer messages: wrong token (401), TLS problems, gateway or Somfy cloud not reachable (logged once, recovery as well), rejected cloud login with the time of the next attempt. A missing or invalid gateway / password stops the plugin with a message instead of a crash
- Somfy cloud: when several requests hit an expired session at the same time, only one new login is made (before: one per request)
- `gateway` and `token` (names of `homebridge-tahoma-local`) are accepted as aliases for `user` and `password`
- Readable command labels also with the local API, e.g. "Bad - Close 100% - Apple Home" (before: "setClosure.100"); labels are always English. The TaHoma app shows them in its history only for commands sent through the Somfy cloud
- Errors reported to Apple Home use the proper HAP status (no generic error in the Home app)
- Troubleshooting page lists the new log messages and what to do

### Removed

- Device types that cannot be connected to a TaHoma gateway: Hitachi heat pumps (Hi Kumo) and Honeywell evohome
- The undocumented `proxy` option
- French command labels and the request for the setup location at startup (cloud): labels are English like the rest of the plugin

## 2.4.5 (2026-11-19)

### Changed

- **Announcement: from version 3.0.0 this plugin supports Somfy TaHoma only** (local API and Somfy cloud). Cozytouch (Atlantic / Thermor / Sauter), Hitachi Hi Kumo, Flexom and Rexel Energeasy keep working in 2.x, but are not tested – the maintainer can only test with a Somfy TaHoma gateway. The plugin logs a warning at startup for these services; the README and the settings form say so as well
- README: plugin icon at the top (also on npm and in the Homebridge UI)

## 2.4.4 (2026-11-19)

### Fixed

- Local API: a device whose change did not reach the plugin (e.g. a garage door closed with its remote, still shown as open in Apple Home) is corrected after at most 5 minutes instead of 30 – the full refresh now runs every 5 minutes by default. Requires `@tplnet/overkiz-client` ^1.3.4. A configured "Full refresh interval" is kept
- Settings form, README and troubleshooting page describe the new default and the case of a missed change

## 2.4.3 (2026-11-18)

### Changed

- Settings form: a note at the top explains the **+** button – one configuration per gateway or cloud account, another one only for a second gateway or account, each with its own name as a separate child bridge. Clearer descriptions for name, user / gateway and password / token
- Settings form, *Device specific config*: each entry is a collapsed line named after its device (new entries: "New entry – enter a device name"), the button says "Add device or type" instead of "Add devices config"; shorter help text per entry
- Settings form, hidden devices: button "Add device or scenario to hide"
- README: new section "Several gateways or accounts"

### Fixed

- Settings form: the example "Configure device <name>" in the descriptions was shown as "Configure device " (the name in angle brackets was swallowed as HTML)

## 2.4.2 (2026-11-18)

### Changed

- Settings form: the section "What" is now called *Devices and scenarios* and explains what it does. Hidden devices: description of which name or type to enter and where to find it, and that a hidden device is removed from Apple Home. Scenarios: noted that they only work with a cloud service
- Settings form, *Advanced settings*: clearer names and descriptions (update interval, full refresh interval, certificate check); the global debug log can now be switched on here
- README: options and troubleshooting described accordingly; the full refresh does not help for devices without feedback (RTS) – the old text suggested it

### Fixed

- Hiding a device or scenario now also works with the name shown in Apple Home and in the log, not only with the name from the TaHoma app
- `exposeScenarios` with a list of scenario names now exposes only these scenarios, as documented (before, all scenarios were exposed)

## 2.4.1 (2026-11-17)

### Changed

- Settings form, *Device specific config*: explains what it is for and which device name to enter (as shown in the log at startup: "Configure device <name>"). The options are grouped by device kind, each with a description of what it does and for which devices it is meant. New in the form: start delay for the movement duration, pedestrian opening for gates and the heating options
- README: section "Device specific configuration" rewritten accordingly

### Fixed

- A device specific entry now also matches the device name shown in Apple Home and in the log. Before, only the name from the TaHoma app worked, which can differ slightly (e.g. "Büro kl." in the TaHoma app, "Büro kl" in Apple Home)
- Removed the alarm option "occupancy sensor" from the settings and the README – it had no effect
- "Reverse direction" is no longer offered for garage doors – it only works for roller shutters and similar devices

## 2.4.0 (2026-11-16)

### Added

- Troubleshooting for a single device: with `"debug": true` in its device specific settings (settings form: *Device specific config* → *Troubleshooting*), the log shows at startup which commands and states the gateway offers for this device, plus the detailed log of its commands. Helps to find out why a device does not report changes (e.g. a garage door operated with its remote)

## 2.3.10 (2026-11-16)

### Fixed

- Log after Apple Home scenes: no more "setClosure undefined" lines for every device. Requires `@tplnet/overkiz-client` ^1.3.3, which marks only the devices that really failed. A failure is now logged as "FAILED:" with the reason from the gateway; without a reason, the gateway's message is logged, so the cause is visible

## 2.3.9 (2026-11-14)

* Fix: the settings form no longer shows "Config validation failed" because of the empty device-specific entry the form adds by itself – the device name of a `devicesConfig` entry is optional in the schema, entries without a device name are ignored by the plugin

## 2.3.8 (2026-11-13)

* Fix: roller shutters, blinds and awnings no longer stay on "Closing…"/"Opening…" in Apple Home when the motor reports its end position slightly off (e.g. 98 % closed instead of 100 %). A reported position within 3 % of the target position is shown as the target

## 2.3.7 (2026-11-13)

* Requires `@tplnet/overkiz-client` ^1.3.2: no wrong `TIMED_OUT` 2 minutes after a successful command with the local API; the device is no longer considered busy after completion, so state changes (remote, TaHoma app) show up right away
* Names: when the gateway reports its default name for a known device (e.g. "IO (5978041)" after a gateway restart, before the names from the TaHoma app are synchronised again), the current name is kept. Real renames in the TaHoma app are still taken over; service names follow the accessory name

## 2.3.6 (2026-11-13)

* Requires `@tplnet/overkiz-client` ^1.3.1: faster reconnect after a gateway outage (last known IP address), clearer log messages, expected `400 No registered event listener` after a gateway restart handled as info
* Fix: `HAPStatus` is taken from the Homebridge API (`api.hap`) instead of importing the `homebridge` package at runtime – the plugin no longer depends on Homebridge's package being resolvable from the plugin directory
* Log: "Rename accessory …" no longer claims the naming rules as reason (also shown for devices renamed in the TaHoma app)
* Wording: "Apple Home" instead of "HomeKit" in README, settings and the execution label shown in the TaHoma app history (" - Apple Home")

## 2.3.5 (2026-11-12)

* Fix: accessory and service names are made HomeKit compatible (must start and end with a letter or number), e.g. "Büro kl." → "Büro kl", "IO (6649146)" → "IO 6649146". Removes the HAP-NodeJS "invalid 'Name' characteristic" warnings; cached accessories are renamed once (log: "Rename accessory …"). Names in the TaHoma app are not changed
* Display name in the Homebridge UI: "Homebridge Somfy TaHoma (tplnet)"

## 2.3.3 (2026-11-12)

* Fix: a discovery retry after a partial failure no longer builds already mapped accessories twice (duplicate state listeners)
* Config schema/README: `pollingPeriod` defaults 5 s (local) / 60 s (cloud), minimum 1 s for the local API
* README: migration from `homebridge-tahoma` – never install both plugins at the same time (Homebridge would remove the cached accessories)
* Works with `@tplnet/overkiz-client` 1.3.0 (faster local polling, polling back-off capped, mDNS fixes)

## 2.3.2 (2026-11-12)

* Security: removed dependency `moment` (GHSA-4p3w-j4w9-5jqw); the `lowSpeed` time slot is computed with `Date` (same behaviour, verified against the old implementation)
* Security: lockfile pulls axios 1.21.1 / follow-redirects 1.16.3 through `@tplnet/overkiz-client`; dev dependencies fixed (`npm audit fix`, minimatch override) – `npm audit` reports 0 vulnerabilities

## 2.3.1 (2026-11-12)

* Requires `@tplnet/overkiz-client` ^1.2.0: cloud rate limits respected (default `refreshPeriod` 1440 min in the cloud, no re-login on 429), local API: TLS verified with the Overkiz root CA (`tlsInsecure` as fallback), discovery via mDNS `gateway_pin`, high priority/scenarios/refresh fall back gracefully
* Fix: a failing scenario list no longer aborts device discovery
* Startup state refresh only on cloud services
* Config schema/README: `refreshPeriod` defaults, new `tlsInsecure` option; issue template points to the Somfy Developer Mode

## 2.3.0 (2026-11-12) – fork

* Forked from dubocr/homebridge-tahoma 2.2.64, published as `@tplnet/homebridge-tahoma`
* Uses forked API client `@tplnet/overkiz-client` (npm alias, imports unchanged)
* Platform name `Tahoma` unchanged – drop-in replacement
* Release via GitHub Actions + npm Trusted Publishing; no automatic version bump on publish
* Fix: discovery retry delay is capped at 5 minutes (was doubling forever; upstream PR #572)
* Fix: commands no longer get overwritten by a stale server state right after sending (in-flight tracking for `isIdle`), no EventEmitter leak warnings on batched commands (from maximekduval/homebridge-tahoma)
* Fix: process-wide error handlers are installed only once
* Feature: one full-state refresh after startup; `refreshPeriod: 0` disables the periodic refresh (from maximekduval/homebridge-tahoma)
* Includes `@tplnet/overkiz-client` 1.1.x fixes: lost batched commands, reconnect after network error
* Node.js 26 supported (`engines`, CI matrix); tested with Homebridge 2.5.0

## 2.2.54 (2022-12-20)

### Bug Fixes

* Fix nodejs compatibility to node v12.4.0
