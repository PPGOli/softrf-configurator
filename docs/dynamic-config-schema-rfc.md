# Dynamic configuration schema — protocol proposal

Status: implementation RFC for `feature/dynamic-config-schema`

## Goal

Make the configurator discover the settings supported by the connected SoftRF firmware, rather than maintaining a second, hand-written list of controls. The device is authoritative for parameter names, types, limits, choices, defaults and current values.

This requires a coordinated firmware and configurator change. The existing `$PSRFC,?` response remains supported for legacy configurators and firmware.

## Compatibility and capability negotiation

1. On connect, the configurator sends the schema-capability query.
2. A firmware that supports this RFC returns a schema version and transfer identifier.
3. If no valid response arrives before the configurable timeout, the app falls back to its legacy fixed `PSRFC` parsing path.
4. Unknown schema versions and unknown field types are skipped safely; they must not terminate parsing of subsequent fields.
5. The configurator must not write values until the schema has been completely received and validated.

The capability query must be distinct from the existing `$PSRFC,?` request so old firmware does not misinterpret it as a legacy configuration request.

## Proposed logical schema

The schema is UTF-8 JSON, transported as length-bounded fragments over the existing BLE string channel. A complete schema document has this shape:

```json
{
  "protocol": "softrf-config-schema",
  "version": 1,
  "device": {
    "firmware": "…",
    "model": "…"
  },
  "parameters": [
    {
      "id": "aircraft_type",
      "label": "Aircraft type",
      "group": "General",
      "type": "enum",
      "readOnly": false,
      "value": "PARAGLIDER",
      "options": [
        {"value": "PARAGLIDER", "label": "Paraglider"},
        {"value": "GLIDER", "label": "Glider"}
      ]
    },
    {
      "id": "tx_power",
      "label": "Transmit power",
      "group": "Radio",
      "type": "integer",
      "unit": "dBm",
      "value": 20,
      "min": 0,
      "max": 20,
      "step": 1
    },
    {
      "id": "enabled",
      "label": "Enabled",
      "group": "Radio",
      "type": "boolean",
      "value": true
    }
  ]
}
```

Required fields: stable `id`, display `label`, `type`, and current `value`. Optional presentation and validation fields include `group`, `description`, `unit`, `min`, `max`, `step`, `options`, and `readOnly`.

Initial supported types: `boolean`, `integer`, `number`, `string`, and `enum`. A malformed parameter is rejected individually, not the whole schema.

## Transport/framing requirements

- Use the BLE string characteristic already consumed by the configurator.
- Define explicit message kinds for schema request, schema fragment, value read, value write, acknowledgement and error.
- Every schema fragment carries transfer ID, fragment index, fragment count and payload length. The receiver reassembles by transfer ID, rejects duplicates with conflicting content, enforces a documented maximum document size, and validates UTF-8/JSON after completion.
- A fragment boundary is not a JSON boundary; the app must reassemble before parsing.
- Include a checksum or integrity validation over the complete schema payload in the final fragment.
- Firmware must not emit a partial schema as if it were complete.

Concrete command tokens and checksum syntax must be finalized against the firmware's existing NMEA/BLE command dispatcher before implementation; this RFC deliberately does not pretend the current `PSRFC` command already supports schema enumeration.

## Read/write semantics

- Read by stable parameter ID, not display label or UI position.
- Write includes schema version, parameter ID and typed value.
- Device validates type, range and enumerated membership; invalid writes return a structured error and never silently clamp.
- A successful write ACK means accepted, not necessarily persisted. Return explicit `applied` and `persisted` status (or a persistence error).
- Configurator reads back the parameter after write and displays the actual device value.
- Firmware exposes a schema revision or digest. If it changes during the session, app refreshes schema and values before further writes.
- UI marks read-only parameters and omits write controls for them.

## Configurator implementation sequence

1. Add schema request/fragment assembler and timeout/fallback.
2. Parse schema into typed parameter records.
3. Render controls grouped by `group`; preserve stable ID-to-control mapping. For App Inventor, this requires a dynamic component/layout capability or an extension that creates controls at runtime—the current SoftRF extension only exposes fixed command strings and NMEA events.
4. Add typed read/write, ACK/error handling and readback verification.
5. Keep existing static settings UI available for firmware that does not advertise schema v1.

## Acceptance criteria

- Legacy firmware still connects and configures through the existing fixed interface.
- Schema-capable firmware exposes every supported setting without app-side per-setting hardcoding.
- Fragmented schemas reassemble correctly; timeout, corruption, unknown types and malformed entries are handled without app crash or BLE deadlock.
- Every editable value is range/type checked on-device and read back after writing.
- Unknown future fields are ignored safely.
