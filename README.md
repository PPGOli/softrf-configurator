# SoftRF MB Configurator

An MB-firmware-focused companion configurator for **SoftRF**, based on the Android/App Inventor project by [egzumer](https://github.com/egzumer/softrf_configurator).

This fork adds configuration-page work for **Moshe Braner’s SoftRF-MB firmware**. It is intended for devices running Moshe’s MB firmware—not as a generic replacement for the upstream SoftRF configurator.

## Compatibility

- **Firmware:** [Moshe Braner’s SoftRF repository](https://github.com/moshe-braner/SoftRF), including the MB-specific settings and command interface documented there.
- **Configuration protocol:** MB NMEA-style `$PSRFS` setting commands and the documented save command.
- **Firmware-dependent options:** available settings, names, valid values, and behavior depend on the MB firmware revision and the hardware target. Consult the MB documentation shipped with the firmware you run.
- This project is **not the firmware itself** and does not build, flash, or update SoftRF-MB.

## MB settings pages

- [Radio settings](app-assets/mb-radio-settings.html) — RF protocol/alternate protocol, region, aircraft identity/type, alarms, NMEA output, relay and logging options.
- [Live settings UI](app-assets/mb-live-settings.html) — MB `$PSRFS` poll/readback UI and setting controls (requires the App Inventor BLE bridge).
- [Display and UI settings](app-assets/mb-display-settings.html) — units, rotation/orientation, view mode, zoom, aircraft database and ID preference, anti-ghosting and traffic display options.

The pages prepare MB settings commands using NMEA XOR checksums. The individual-setting form is:

`$PSRFS,0,<setting>,<value>*CS`

The documented save-and-reboot command is:

`$PSRFC,SAV*3C`

Use the command syntax and save behavior specified in Moshe Braner’s documentation for your firmware version.

## Current implementation status

The MB HTML pages are configuration-command/UI prototypes. **They do not currently provide verified live BLE polling, automatic read-back, or end-to-end write confirmation from a physical device.** Do not assume values shown in the pages are the device’s current settings; verify changes on the device.

## Documentation

- [Moshe Braner SoftRF-MB source repository](https://github.com/moshe-braner/SoftRF)
- [MB user guide](https://github.com/moshe-braner/SoftRF/blob/master/software/firmware/documentation/SoftRF_MB_user_guide.txt)
- [MB under-the-hood/settings documentation](https://github.com/moshe-braner/SoftRF/blob/master/software/firmware/documentation/SoftRF_MB_under_the_hood.txt)
- [Original Android/App Inventor configurator](https://github.com/egzumer/softrf_configurator)

## Disclaimer

This is an independent fork/extension. It is not an official Moshe Braner release and should not be presented as endorsed by him. Check the relevant firmware documentation before sending commands or changing radio parameters.
