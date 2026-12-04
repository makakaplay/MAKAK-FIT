# MAKAK FIT 2.2 — Motion Design

- Shared timing/easing tokens; short 80–260 ms transitions.
- Entry animation for onboarding and navigation between routes (including routes within the same workout/journal group). Uses Web Animations only when available; no duplicate DOM or screenshot of personal data. Does not remount editors to animate routes. Navigation is not delayed.
- Mobile sidebar slides, overlay fades; closing through Escape or the close button returns focus. Closed menu is inert and hidden from assistive technology. Desktop navigation stays unchanged.
- Smooth dark-to-dark theme surface changes; light/dark switches immediately to avoid intermediate low contrast.
- Button feedback, navigation confirmation, completion cue, chart bar transitions, and exact fractional rest timer (transform rather than width; existing 250 ms updates).
- Settings allow smooth/minimal motion and disabling animations. OS reduced-motion also disables exercise autoplay/playback, keeping manual pose controls. No endless decorative loops.
- Tests: fractional timer; existing offline browser scenario extends to reduced-motion and motion preference. Same IndexedDB and archive schema. Version 2.2.0, Android code 13.
- Physical phone performance and visual smoothness, including 90/120 Hz, are not measured; no guaranteed frame rate. Real device / visual checks remain necessary. The animation player is still a schematic 2D preview, not a medical or biomechanical model. 
