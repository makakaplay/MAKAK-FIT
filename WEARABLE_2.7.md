# MAKAK FIT 2.7 — Wearable Ecosystem

## Реализовано
- CSV mapping wizard: manual assignment of date/time and measurement columns, source, origin, metric, unit and timezone. One metric per import; supported CSVs must have a header, comma or semicolon delimiter and ISO-compatible dates. Explicit conversion from lb, km, h, seconds and fractional SpO2 when selected. Intervals required for steps, distance, workouts and sleep. Local preview, bounded input, skipped row details, stable hashed sample IDs and deduplication.
- Atomic snapshot comparison on confirmation for imports and system sync, preserving existing records. No automatic merging of different device origins. Android reads only selected permitted categories when permission information is supplied. Foreground-only manual sync.
- Source diagnostics, category counts and latest recorded interval; clearer device setup guidance.
- Fix Apple Health XML DOCTYPE stripping; reject entity declarations; bound quoted CSV fields.
- 2.6 E2E regression: clicking the bounding box center of a compound SVG path landed between the two chest shapes. Use the existing keyboard-accessible activation in regression test. Actual region pointer targets are the filled shapes, not their gap.
- Tests added for mapping and XML; offline browser scenario covers mapping. Version 2.7.0 / Android code 18.

## Compatibility and blockers
- Apple Watch: existing Apple Health bridge on native iOS; XML export alternative. Real hardware and iOS signing not verified.
- Health Connect: existing Android bridge with user permissions; older data subject to Android history rules. No added background/history permission.
- Mi Fitness: iOS third-party data settings may send supported categories to Apple Health; Android transfer varies. CSV mapping is manual, not a proprietary export parser.
- Huawei: Health Kit requires developer registration, approved access scopes and user authorization; no live HMS integration without these prerequisites. CSV mapping supports suitably formatted tables, not arbitrary Huawei exports.
- Scales: CSV mapping or compatible system health provider. No direct BLE pairing. No system widgets or watchOS companion added. Physical device verification is still outstanding.

Official references checked:
https://developer.android.com/health-and-fitness/health-connect/read-data
https://developer.huawei.com/consumer/en/doc/HMS-Guides/apply_kitservice-0000001050071707/
https://www.mi.com/uk/support/faq/details/KA-230360/
