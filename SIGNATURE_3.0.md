# MAKAK FIT 3.0 — Signature Edition

This is the consolidation of 2.1–2.9. No database or archive schema change and no new external service. Version 3.0.0 / Android code 21.

## Targeted fixes
- 2.9 browser regression: shopping checkboxes previously appeared checked optimistically before the IndexedDB transaction completed; reloading immediately could lose the edit. The checkbox now reflects the committed record only, shows pending status, and the test waits for completed persistence before reload. Individual shopping edits read and patch the existing row atomically; independent field updates are preserved, and deleted rows are not recreated.
- Shared-folder snapshot errors clear session passwords and stop automatic snapshots. Ignore a decrypted preview from an invalidated/backgrounded session.
- Background PIN lock depends on whether a workout exists, rather than the changing workout object.
- Actual bundle version shown in the navigation and diagnostics. CI checks package, lock, displayed and native marketing versions.
- Responsive dashboard screenshots added at 320/768/1440 CSS pixels; screenshot on browser-test failures. Existing test suite continues checking offline workflows, LIVE, backups, import/export, privacy rules, accessibility settings and themes.
- No new calories or body comparison features for minors. No automatic weight increase.

## Release gates
1. CI typecheck, lint, unit tests and production build must pass.
2. Chromium browser scenarios must pass, including the shopping reload regression. Review screenshots for layout issues.
3. Pages deployment and Android build/signature verification must pass; verify release assets and displayed bundle version.
4. Physical Android/iOS device testing, real wearable connections, accessibility and battery measurements, and independent security review remain outstanding.
5. The APK produced by standard CI is a test/debug APK; production signing is not configured. Export a password-protected backup before replacing an installation. No guarantee that debug builds can update each other.
6. No direct Huawei API, BLE pairing, watchOS app, biometric lock, backend account or background cloud sync. Folder snapshots require compatible browser/filesystem or manual ZIP transfer.

Do not label the release stable on all devices until the outstanding device checks have been completed.
