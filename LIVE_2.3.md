# MAKAK FIT 2.3 — LIVE Experience

- Optional session focus mode hides global navigation and shows the selected exercise, sticky session header with exit, and bottom controls for next set/add exercise. No OS fullscreen, screen wake lock or background voice service is claimed. Switching modes does not reset workout state. Focus is session UI state, not a persistent preference.
- Exercise navigation in both modes, next unfinished exercise, set completion via existing validation; no automatic increase of weight or repetitions. Existing replace exercise, copy last results, technique and plate calculator remain available.
- Custom rest 5–900 seconds and ±15 second adjustments; precise pause/resume, existing persistent timer model retained. No timer expiry is inferred from animation.
- Optional Russian voice announces end of rest in an open workout, only with installed local speech synthesis voice. No remote speech service, no personal data in speech. Existing audio/vibration options remain. Background and physical device behavior are unverified.
- Indexed historical previous results once per history update; memoized totals, rather than re-sorting history every timer tick.
- Completion summary with recorded sets, personal records and existing saved history detail.
- Added helper tests and extended existing offline browser scenario to focus mode, custom rest and completion summary. Schema unchanged; backup validates optional voice setting. Version 2.3.0 / Android version code 14.
- Limits: no independent device or visual tests. Focus controls, voice availability, exact timer behavior and new screen require CI and mobile verification.
