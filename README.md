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

- In the Android AIA, **Info** shows device information and the reported settings storage source, **Map** shows traffic, **Base** opens the MB radio/device settings page, and **UI** opens the MB display settings page. The storage source is requested on connection; settings are read when a settings page opens. **Read current settings** in the top bar retries the read. Change only the values you want and tap **Send Settings**.
- **More options → Project on GitHub** opens this configurator’s repository.
- The standalone [radio settings page](appinventor-source/assets/mb-radio-settings.html) and [display settings page](appinventor-source/assets/mb-display-settings.html) read settings automatically after connecting over PC Web Bluetooth; use **Read current settings** to retry. The PC send button asks for confirmation, sends only changed values, then saves and reboots the device. Disconnect Web Bluetooth Terminal before connecting from either page.
- [Live settings UI](app-assets/mb-live-settings.html) remains a prototype and is not part of the AIA.

The AIA polls settings with `$PSRFS,?` and writes changed settings using NMEA XOR checksums. The individual-setting form is:

`$PSRFS,0,<setting>,<value>*CS`

The firmware answers `$PSRFS,?` with a plain-text settings listing (`key,value`, optionally followed by `#` comments); the pages parse that listing as well as individual `$PSRFS` replies.
The Android bridge buffers notifications during readback so that fragmented or rapid responses reach the page in order. Settings not represented on a page are not shown; unrecognized dropdown values are displayed as reported by the device.

When the firmware includes a `settings loaded from:` header, the Android Info page and standalone pages display its reported storage source (for example, `file` or `EEPROM`). If the header is absent, they report that the source was not provided.

On nRF52 devices, MB209 firmware switches the runtime default view to Settings (`viewmode,6`) after a software restart, even if a different value was saved. A subsequent save can store that runtime value; a full power cycle without another save can check the saved default.

The documented save-and-reboot command is:

`$PSRFC,SAV*3C`

The IGC encryption-key page uses the firmware's `$PSRFK` command and reboots when a key is set.

Use the command syntax and save behavior specified in Moshe Braner’s documentation for your firmware version.

## Current implementation status

The AIA includes MB settings polling and readback, and sends changed values plus the documented save-and-reboot command. The standalone PC pages also read and send settings through Web Bluetooth. Physical-device writes have not been verified here; verify changes on the device after it reboots.

The Android BLE send path checks the connection before writing; if disconnected, it alerts instead of attempting a BLE write.

## Documentation

- [Moshe Braner SoftRF-MB source repository](https://github.com/moshe-braner/SoftRF)
- [MB user guide](https://github.com/moshe-braner/SoftRF/blob/master/software/firmware/documentation/SoftRF_MB_user_guide.txt)
- [MB under-the-hood/settings documentation](https://github.com/moshe-braner/SoftRF/blob/master/software/firmware/documentation/SoftRF_MB_under_the_hood.txt)
- [Original Android/App Inventor configurator](https://github.com/egzumer/softrf_configurator)

## Disclaimer

This is an independent fork/extension. It is not an official Moshe Braner release and should not be presented as endorsed by him. Check the relevant firmware documentation before sending commands or changing radio parameters.
