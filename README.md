# SoftRF MB Configurator

An MB-firmware-focused companion configurator for **SoftRF**, based on the Android/App Inventor project by [egzumer](https://github.com/egzumer/softrf_configurator).

This fork adds configuration-page work for **Moshe Braner’s SoftRF-MB firmware**. It is intended for devices running Moshe’s MB firmware—not as a generic replacement for the upstream SoftRF configurator.

[Download the latest APK (version 1.6)](SoftRF_configurator_1.6.apk)

## Compatibility

- **Firmware:** [Moshe Braner’s SoftRF repository](https://github.com/moshe-braner/SoftRF), including the MB-specific settings and command interface documented there.
- **Configuration protocol:** MB NMEA-style `$PSRFS` setting commands and the documented save command.
- **Firmware-dependent options:** available settings, names, valid values, and behavior depend on the MB firmware revision and the hardware target. Consult the MB documentation shipped with the firmware you run.
- This project is **not the firmware itself** and does not build, flash, or update SoftRF-MB.

## MB settings pages

- In the Android AIA, **Info** shows device information and the reported settings storage source, **Map** shows traffic, and **Device** opens the combined radio, display, and device settings page. The storage source is requested on connection; settings are read when the settings page opens. **Read current settings** in the top bar retries the read. Change only the values you want and tap **Send Settings**.
- Map position and traffic markers use a paraglider icon rotated to show direction.
- The separate **I/O** page has **Primary NMEA** and **Secondary NMEA** sections for configuring each output. Each settings-file group has a dropdown of message combinations. The page uses Info's model and software revision to detect the M1 profile for firmware OO211, 122, OO212 and OO213. On **Info**, choose **Handheld Edition (Thinknode M1)** manually if detection fails, or choose Automatic to use detection again. Main baud rate, GDL90 and Dump1090 are shared output settings shown on the primary page; logging remains on **Device settings**. Primary and secondary changes are sent together. Switching to a different app page discards unsent changes.
- Tap **Help** below any Device or I/O setting to expand its explanation; help is available offline and does not change settings.
- The I/O page exposes GNSS talker conversion when firmware reports `gn_to_gp`; experimental M1 firmware converts forwarded basic GGA/RMC talkers to GP. Verify the setting and output on the device.
- **More options → Project on GitHub** opens this configurator’s repository.
- The standalone [device settings page](appinventor-source/assets/mb-radio-settings.html) and [I/O page](appinventor-source/assets/mb-io-settings.html) read settings automatically after connecting over PC Web Bluetooth; use **Read current settings** to retry. They support Nordic UART Service (NUS) and HM-10 BLE serial devices, preferring NUS when both are available. The device must advertise one of these services to appear in the chooser. For a manual profile, choose it on the standalone [Info page](appinventor-source/assets/mb-info.html) and open I/O from there. Switching pages disconnects Bluetooth and discards unsent changes. The PC send button asks for confirmation and transmits changed values and a save/reboot request; this does not confirm the firmware accepted them. Disconnect Web Bluetooth Terminal before connecting from a page.
- An M1 advertising FFE0 can be selected even if its NUS service is not advertised: the standalone pages probe NUS after connecting and fall back to FFE0/FFE1 if needed.
- [Live settings UI](app-assets/mb-live-settings.html) remains a prototype and is not part of the AIA.

### Live NMEA diagnostics

The experimental live-diagnostics AIA adds **Device → Live NMEA and traffic**.
It displays received sentence types and complete valid sentences, position, recent
PFLAA traffic, and checksum errors or bridge gaps. Traffic disappears after 30
seconds without an update. It is a troubleshooting view, not a flight instrument.
Configure the device to send NMEA over Bluetooth, including GGA/RMC and PFLAA
when position and traffic are needed. An empty display can also mean there is no
GNSS fix or no received traffic.

Its existing **Map** also receives RMC position and PFLAA traffic, including
fragmented or combined notifications. A valid RMC fix is required before
traffic is plotted; the map clears the position and traffic when the fix is
invalid or over 10 seconds old. Markers expire after 30 seconds. Tap a marker
for its ID, relative altitude, speed and other received data.

Sentence identifiers and firmware-generated callsign prefixes may indicate the
source. When present with a matching aircraft ID, `FLR`, `FAN`, `OGN` and `ADL`
are shown as source hints for FLARM, FANET, OGN and ADS-L respectively.
They are not guaranteed: a target's own callsign may replace the generated
prefix, and a PFLAA source field alone does not distinguish these radio
protocols. Other sentence types are shown as received rather than guessed.

The viewer is also available as a standalone
[Web Bluetooth page](appinventor-source/assets/mb-live-nmea.html). The Android
bridge uses the existing FFE0/FFE1 connection; standalone Web Bluetooth supports
NUS and FFE0/FFE1. The experimental AIA can be reproduced with
`scripts\build-softrf-extension.ps1 -JavaHome <jdk17> -R8Jar <r8.jar> -OutputDirectory <new-directory>`
followed by
`scripts\package-live-nmea.ps1 -InputAia <valid-experimental.aia> -OutputAia <new.aia> -ExtensionDirectory <new-directory>`.
It has not been imported into App Inventor or tested with an Android device and
an M1. The existing APK is unchanged.

The AIA polls settings with `$PSRFS,?` and writes changed settings using NMEA XOR checksums. The individual-setting form is:

`$PSRFS,0,<setting>,<value>*CS`

The firmware answers `$PSRFS,?` with a plain-text settings listing (`key,value`, optionally followed by `#` comments); the pages parse that listing as well as individual `$PSRFS` replies.
Each NMEA message dropdown is enabled once its current value has arrived and a device profile is available; sending waits until the read finishes. They update the selected combination while preserving unexposed bits in the device's NMEA masks. Firmware-hidden or file-only settings are not included. The M1 OO211 profile offers USB and Bluetooth destinations and excludes AHRS and Dump1090, which are not compiled into that firmware. The general profile is not capability detection: other devices and firmware may have different capabilities. Selecting the same primary and secondary NMEA destination causes the firmware to disable the secondary output on startup.
An experimental port can advertise `config_d1090,1` to enable USB and Bluetooth
Dump1090 choices in the M1 profile; the original M1 firmware keeps them disabled.
Dropdowns show the reported value after readback and only changed settings are sent. Framed `$PSRFS` replies are accepted only with a valid checksum; plain-text bulk readbacks have no checksum. Before readback dropdowns show a non-selectable “Not read” indicator. Hardware-dependent dropdowns require a device profile. The M1 profile limits operating modes and buzzer options and indicates that the LED ring is unavailable. Screen rotation choices are available, but current M1 firmware ignores the rotation setting. Barometer view requires a detected sensor. The firmware may reset incompatible primary and alternate RF protocols; PFLAA and FNNGB are alternative traffic formats and cannot be selected together.
Radio protocol **FLRM.V7** is the firmware's Latest (2024 FLARM-compatible) protocol; PAW means PilotAware. Legacy is hidden from the menus but remains visible as a reported value if already saved. Firmware codes are unchanged. For the Handheld Edition profile, known incompatible primary/alternate combinations are blocked before sending when both values are known; read the current settings first. OGNTP or ADS-L cannot have FANET or PAW as the alternate, but the reverse order is supported by the checked firmware.

The protocol controls separately show the last device-reported value, even if an edited selection is retained during a read. On the M1 settings screen, `P:` contains both radio protocols (for example `P:T+F` for FLRM.V7 + FANET); `A:` is the alarm method, not the alternate protocol. FLRM.V7 alone is shown as `P:FLR` in updated firmware or `P:LAT` in earlier versions. Selecting None sends `altprotocol,0` when it differs from the last read value. Read again after the device reboots to verify the change.
Team member ID and FANET name are empty until readback and then show the device's reported values.
The Android bridge buffers notifications during readback so that fragmented or rapid responses reach the page in order. If ghost removal or an NMEA mask is missing from the bulk read, the app queries it separately and checks the reply checksum. If it still cannot be read, it remains unread and the page reports it; NMEA mask editing stays disabled to protect unexposed bits. Settings not represented on a page are not shown; unrecognized dropdown values are displayed as reported by the device.

When the firmware includes a `settings loaded from:` header, the Android Info page and standalone pages display its reported storage source (for example, `file` or `EEPROM`). If the header is absent, they report that the source was not provided.

On nRF52 devices, MB209 firmware switches the runtime default view to Settings (`viewmode,6`) after a software restart, even if a different value was saved. A subsequent save can store that runtime value; a full power cycle without another save can check the saved default.

The documented save-and-reboot command is:

`$PSRFC,SAV*3C`

The IGC encryption-key page uses the firmware's `$PSRFK` command and reboots when a key is set.

Use the command syntax and save behavior specified in Moshe Braner’s documentation for your firmware version.

## Current implementation status

The AIA includes MB settings polling and readback, and sends changed values plus the documented save-and-reboot command. The standalone PC pages also read and send settings through Web Bluetooth. Firmware settings support may be incomplete or read-only; command transmission does not establish that changes were applied or saved. Physical-device writes have not been verified here; verify changes by reading them back after any reboot.

On the standalone pages, a checksummed `$PSRFS,ERR,READ_ONLY` or `$PSRFC,ERR,READ_ONLY` notification disables editing and further sends for the page session; reads remain available. Reload to try another device. A reply can arrive after a command is already in flight, including the save request, so the resulting device state is not assumed. No error response is not proof of write support.

When experimental firmware reports `config_transaction,1`, the source settings pages send a transaction count before changed settings and prevent edits to values the device did not report. Both the standalone pages and experimental Android bridge wait for a checksummed staged acknowledgement before each next command, and only then request a save. The standalone pages disconnect on staging errors or timeouts. A disconnect, error, or timeout does not confirm the save; reconnect and read settings after reboot. Updated experimental firmware permits file-backed transactions only with USB physically disconnected. Neither Android transaction writes nor physical-device behavior have been verified.

The experimental Android bridge can be added to a known-valid project with `scripts\package-transaction-bridge.ps1`, using distinct input and new output AIA paths. It is not present in older AIA builds. The BLE send path checks the connection before writing; legacy firmware without transaction support uses the existing unconfirmed send path. Do not rely on send status as confirmation that a write succeeded.

NUS support is currently limited to standalone Web Bluetooth; the Android BLE bridge and the existing APK/AIA have not been updated. The checked-in `Screen1.bky` contains unresolved merge conflict markers and cannot safely be rebuilt or modified as-is. Physical-device testing of either BLE profile remains necessary.

## Documentation

- [Moshe Braner SoftRF-MB source repository](https://github.com/moshe-braner/SoftRF)
- [MB user guide](https://github.com/moshe-braner/SoftRF/blob/master/software/firmware/documentation/SoftRF_MB_user_guide.txt)
- [MB under-the-hood/settings documentation](https://github.com/moshe-braner/SoftRF/blob/master/software/firmware/documentation/SoftRF_MB_under_the_hood.txt)
- [Original Android/App Inventor configurator](https://github.com/egzumer/softrf_configurator)

## Disclaimer

This is an independent fork/extension. It is not an official Moshe Braner release and should not be presented as endorsed by him. Check the relevant firmware documentation before sending commands or changing radio parameters.
