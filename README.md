# SoftRF MB Configurator

Forked from [egzumer/softrf_configurator](https://github.com/egzumer/softrf_configurator), the upstream Android/App Inventor configurator. This project also builds on the SoftRF firmware ecosystem.

This repository contains the Moshe Braner (MB) settings UI work for the SoftRF Configurator.

## Source and protocol

The settings pages generate MB NMEA configuration sentences:
- `$PSRFS,0,<setting>,<value>*CS` for individual settings
- `$PSRFC,SAV*3C` to persist the staged settings and reboot

Each checksum is calculated as the NMEA XOR checksum. The page output is designed to be sent by the existing app BLE UART path.

## Radio settings

See `app-assets/mb-radio-settings.html` for primary and alternate RF protocols, `flr_adsl`, region, aircraft identity, alarms, NMEA outputs, relay and logging.

## Display/UI settings

See `app-assets/mb-display-settings.html` for units, screen rotation, view mode, radar orientation, zoom, aircraft database, ID preference, anti-ghosting and traffic filter.

## Important compatibility note

Settings availability depends on the MB firmware build and hardware. This UI writes settings; it does not yet read the current values back from the device. Confirm the settings after reboot using the MB Configurator or the device's settings interface.

Specification: [SoftRF MB user guide](https://github.com/moshe-braner/SoftRF/blob/master/software/firmware/documentation/SoftRF_MB_user_guide.txt) and [under-the-hood settings documentation](https://github.com/moshe-braner/SoftRF/blob/master/software/firmware/documentation/SoftRF_MB_under_the_hood.txt).
