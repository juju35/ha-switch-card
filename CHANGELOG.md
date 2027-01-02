# Changelog

## 1.21.1 - 2027-01-02

### Maintenance
- Build tools updated; nothing changes in the card.

## 1.21.0 - 2027-01-02

### Features
- **SNMP Device: picking the switch is enough.** The port that leads to the rest of the network is found too, so its traffic shows without `uplink_port`: the port with *uplink* in its name or alias, else the one with the most traffic since the switch started. `uplink_port` still picks another one, and `uplink_port: 0` shows no traffic.
- With `device_id` (SNMP Device and UniFi), an unset `subtitle` is the maker and the model of the switch, and an unset `url` its own page when the device has one. `show_subtitle: false` hides the subtitle.
- A new card starts with the switch of SNMP Device or UniFi found in Home Assistant, instead of any `switch` entity.

## 1.20.1 - 2027-01-02

### Fixes
- Visual editor: the switch of SNMP Device or UniFi (`device_id`) is the first field, no longer inside the folded *Ports* section, with its uplink port next to it.
- Visual editor: once the switch is picked, a field left empty says what the card found for it (uptime, connectivity, traffic, model…) instead of looking unset.
- Visual editor: the uptime unit is no longer asked for a sensor that gives a boot time, which has no unit; the default model and unit read as in their lists.

## 1.20.0 - 2027-01-01

### Features
- **SNMP Device switches** ([ha-snmp-device](https://github.com/juju35/ha-snmp-device)): pick the switch with `device_id` (the device selector in the visual editor of both cards) and there is no entity to name. Its ports are found with their link, speed, alias and rates, and its name, state, uptime, CPU, memory, temperature and PoE power are read too. A Netgear GS308T gets its drawn front panel by itself.
- `uplink_port`: with SNMP Device, the port whose traffic the card shows.

### Fixes
- UniFi: when the switch no longer answers, the card keeps its height, its ports, temperature and PoE power shown without a value. It got shorter, and a dashboard scrolled to its end moved up.

### Performance
- The card writes nothing when an update does not change what it shows (the last decimals of a sensor).

## 1.19.0 - 2027-01-01

### Features
- **`animations: false`**: stops everything that moves in one card, its animations and its transitions, and keeps its states and its buttons. In YAML and in the visual editor, for the full card and the mini card. Nothing changes without it, and the reduced motion setting of the system still stops them everywhere.

### Performance
- The JavaScript files of the release are minified: they are about a quarter smaller, so dashboards download and read them faster. Nothing else changes.

## 1.18.1 - 2026-12-27

### Fixes
- With the classic header (`illustration: false`), a page scrolled to its end no longer moves up when the card is drawn again.

## 1.18.0 - 2026-12-25

### Features
- **UniFi switches** (#95): pick the switch with the new `device_id` option (a device selector in the visual editor of both cards) and its ports are found automatically, renamed ones included, whether they are on the switch's device or devices of their own (Home Assistant 2026.12). Its name, state, uptime and temperature are read too.
- Each UniFi port is colored by its link speed: normal (green), slower than expected (orange), down (red, `watched_ports` only) or empty (grey). `expected_speed` sets the speed expected everywhere (1000 Mbit/s by default) and `expected_speeds` (YAML only) that of some ports. A port at 10 Mbit/s reads *possibly empty* unless something tells it is in use: an empty gateway port may report that speed.
- PoE power per port and in total, and a tile per port in use (`show_ports: false` removes them). The mini card shows the colors, the ports up and the total PoE power.
- A hint when the link speed or PoE power sensors are missing, as UniFi Network disables them by default (`show_hints: false` removes it).

## 1.17.5 - 2026-12-12

### Fixes
- **The cards no longer stay in English on the first opening of the app**: only English ships in the bundle, every other language is fetched when a card first needs it, and the cards are redrawn once it is in. That redraw only reached the cards attached to the page, while Home Assistant builds a view's cards and gives them their state before attaching them (one by one in the masonry view, and a cached view keeps them detached): a card drawn in English meanwhile kept English until the page was reloaded. Every card and visual editor configured so far is now redrawn, attached or not; the language picked in Home Assistant's profile is fetched at start-up even when the page does not show it yet; and a language file that fails to load (a cold start, a network hiccup) is fetched again a few times, with a growing delay.
- **Outline buttons in the power-off confirmation, as on the other ha-* cards**: Cancel and Turn off have a thin outline on a see-through face (no filled face any more), Turn off with an accent outline and text, a hovered button a light accent face; 18 px radius, same size.

## 1.17.4 - 2026-12-10

### Fixes
- Status pill: placed again whenever the card's width changes, even by a fraction of a pixel. The width was rounded, so a card crossing a CSS breakpoint by a quarter of a pixel kept the old placement, the title cut beside the pill.
- Status pill: a title cut by less than a pixel is now seen — its whole width is measured from its text (fractional), not from the whole-pixel scroll and client widths.

## 1.17.3 - 2026-11-24

### Maintenance
- The card source is split into ES modules: `src/` (entry `src/index.js`), cut at its sections, with the translations in one file per language (`i18n/<lang>.js`). `scripts/bundle.mjs` concatenates them back, in their original order, into the same single file and per-language files as before; the tests evaluate that bundle.

## 1.17.2 - 2026-11-22

### Performance
- Card picker: the previews are back (`preview: true`), and light. Each card's preview is drawn only once it scrolls into view of Home Assistant's card picker, which otherwise builds the preview of every card at once: until then it holds Home Assistant's state (no render, no history request, no animation). On a dashboard or in the card editor the card is drawn as before.

## 1.17.1 - 2026-11-22

### Performance
- Card picker: the cards no longer ask Home Assistant for a live preview (`preview: false` in `window.customCards`). The picker drew every card at once (history requests, animations), which made the list slow to open; it now shows each card's description instead.

## 1.17.0 - 2026-11-20

### Features
- `show_subtitle` option (`true` by default), in the visual editor of both cards, as in the other juju35 cards: `false` hides the subtitle.

### Fixes
- Mini card: a tap elsewhere on the page brings the compact view back on iOS too (caught on the pointer: iOS sends no click for a tap on a spot that is not clickable; a press in the card released outside does not count), and the card is back in its compact view when it leaves the page. The power-off confirmation closes the same way on a tap elsewhere.
- The status pill is placed from the card's first frame: it was measured before Home Assistant's `<ha-card>` had laid out its content (0 px wide), so it showed under the title for a frame (or beside it, for a frame, when it belongs under it) before jumping to its place. It is now fitted once the card is drawn.
- The power-off confirmation closes, without turning anything off, when the card leaves the page (another view, the editor, a conditional card hidden): it no longer comes back open with the card.

### Performance
- The number formats are made once per language and number of decimals instead of at every number of every render.

### Maintenance
- Tests: a browser test checks that the cards never move the dashboard: a state change of another entity writes nothing in the card, a change of its own entities patches it in place (no node replaced, pictures kept) and its height stays the same on every frame.

## 1.16.1 - 2026-11-18

### Fixes
- Illustrated header: `auto` now follows the Home Assistant theme alone — a light theme keeps the day picture after sunset, a dark theme still shows the night one.

## 1.16.0 - 2026-11-17

### Features
- **Illustrated header: traffic flow** instead of the front panel drawn again, on the full card and the mini card (compact and expanded): a download lane (green, right to left) and an upload lane (blue, left to right) from `traffic_in_entity` / `traffic_out_entity`, each with its rate on its left, packets running faster as the rate grows (log scale, 4.8 s at 1 kB/s to 0.6 s at 1 GB/s, snapped to a few paces so a small change does not restart them). A lane at rest (no traffic) or the switch down has no packets; packets stand still under `prefers-reduced-motion`. Without a traffic sensor the header keeps its network background and the title takes the room. The header's activity LEDs go with the drawn panel. README GIFs of the flow on both cards, light and dark.

## 1.15.0 - 2026-11-17

### Features
- **Illustrated header** on the full and the mini card (90px): the card's own front panel (generic or Netgear GS308T, with its port colours: up, unplugged, watched port down in red) drawn big on a network background (compact mini card; the full card shows its panel right under the header), the title and the status pill on its left, a 10px network strip along the bottom (flowing blue dashes while up, red dashes when the switch is down). The header icon keeps the status colour. Night picture after `sun.sun` or the dark theme, forced with `illustration_theme: day | night`; `illustration: false` keeps the classic header. Both options are in the visual editor (full and mini card); the flowing strip stays still under `prefers-reduced-motion`.
- **Activity LEDs** in the compact mini card's header: the LED of each port with link flickers at its own rhythm, like the panel's "Blink=ACT" (on the generic panel, the two small LEDs under each port); the power LED stays steady, everything stops while the switch is down, and nothing moves under `prefers-reduced-motion`. README GIFs of both panels, light and dark.
- Status pill on the title row right after the name only when the whole name and its whole text fit there (measured, in every language); otherwise on its own line under the subtitle (then kept to one line), and only its dot and port count when even that does not fit in the banner above the network strip or beside the panel, or at 200 px or less; the same rule on the classic header; the power toggle and the mini card's expand / collapse button (24 px, round, frosted) on the banner's top line, at its right.
- Illustrated header: the power toggle becomes a round `mdi:power` button (24 px, frosted like the expand / collapse button, 4 px left of it), in the status colour while on and grey while off, with the same power-off confirmation. Only the compact mini card draws the front panel (with its activity LEDs) in the header: the full card and the mini card's expanded view show it right under the header, so their banner keeps the background, the network strip, the icon, the title, the pill and the buttons.
- Night picture with the dark theme even while the sun is up (a day picture would glare on a dark dashboard); `illustration_theme: day | night` still forces one.

### Fixes
- Switch down (turned off, status or connectivity offline or unavailable): the ports are drawn off (grey) instead of following their sensors' last state.
- The 24 h traffic curves no longer run under the text: the download / upload tiles draw theirs in a 24 px band of their own under the rate and its total ("Total 172 GiB"), and the mini card's rate chips in a thin band under the rate.

## 1.14.1 - 2026-11-14

### Fixes
- **Visual editor**: `show_history` (and `zoom` on the mini card), on by default, now show checked while the YAML does not set them, and stay out of the YAML while on.
- **Visual editor**: `port_names` written as a map (`{1: NAS, 5: AP}`) shows as the names in port order instead of an empty field, and `watched_ports` written as numbers (`[1, 3]`) or as `"1, 3, 8"` shows the selected ports; the editor saves the ports as numbers and drops trailing empty names.

## 1.14.0 - 2026-11-12

### Features
- `show_title` option (also in the visual editor) hides the header's name (the status pill stays), for a card placed under a section heading of its own (asked in juju35/ha-vehicle-card#72).

## 1.13.1 - 2026-11-09

### Fixes
- Translations: the cards are defined once the page's language file has arrived (at most 1.5 s; Home Assistant builds a card when its element gets defined), so the first render is already translated instead of English then redrawn; until a language file is in, a missing text reads the English one wherever the card has no fallback of its own.

## 1.13.0 - 2026-11-09

### Performance
- **Translations load on demand**: the bundle keeps English only (114 KB → 102 KB) and each other language is its own `ha-switch-card.i18n.<lang>.js` file next to it, fetched the first time a card needs it. Home Assistant loads every dashboard resource on every dashboard, so each page used to download and parse all 22 languages to use one. Until a language file has arrived (a few milliseconds), texts fall back to English, and the cards redraw once it is there.

### Maintenance
- Build: `scripts/i18n-split.mjs` splits the built bundle and rebuilds every table from the split files to check them (the build fails on any difference); `src/` keeps every language as before.
- Release: every file of `dist/` is attached. Manual installation copies the translation files too.

## 1.12.0 - 2026-11-08

### Fixes
- Rates computed from the byte counters divided by 1024 while switching units at 1000: 3.4 MB/s read "3.2 MB/s". They are now in powers of 1000 (`kB/s`, `MB/s`), one decimal under 100, as on the system-monitor and internet-box cards.

### Changes
- Totals in binary units (`KiB`, `MiB`, `GiB`) with 2 / 1 / 0 decimals (trailing zeros dropped), as on the other cards.
- Traffic tiles labelled **Download** / **Upload** in every language (the system-monitor card's words) instead of "Incoming / Outgoing traffic"; the editor keeps the sensor labels.

## 1.11.2 - 2026-11-08

### Fixes
- The header power toggle now has an accessible name ("Power: <card name>", in the card's language), and it keeps the keyboard focus when the card is redrawn.
- A new traffic rate or state now updates the card in place instead of rebuilding it, so focus, hover and the power toggle are kept and only the changed text is rewritten.

### Maintenance
- CI and the release workflow now install Playwright's Chromium, which the new browser test of the in-place update needs.

## 1.11.1 - 2026-11-07

### Fixes
- A traffic rate computed from a byte counter now drops to 0 when the counter stops changing (no traffic, or a stalled poll), instead of staying at its last non-zero value.
- An uptime sensor that reports the boot time (a timestamp) now shows the time since then, updated every minute, instead of "0h 0min"; rates and totals use the decimal separator of the card's language.

## 1.11.0 - 2026-11-07

### What's new
- The 24 h traffic curves (full and mini card) now sit on a real time axis over the last 24 hours and break where the recorder has no statistics, instead of joining the points across the hole.

## 1.10.0 - 2026-11-07

### What's new
- Turning the switch off from the header power toggle now asks for a confirmation in a small popup at the top of the card (Cancel / Turn off; Escape or a click outside cancels), since cutting its power can cut the network Home Assistant runs on. Turning it on stays immediate. The new `confirm_off` option (on by default, in the editor) turns it off at once when set to `false`.

## 1.9.1 - 2026-11-07

### Fixes
- Mini card: the header icon keeps the full card's size (40px) in the compact view, like the other cards.

## 1.9.0 - 2026-11-07

### What's new
- **Mini card** `ha-switch-mini-card`: header with the status and the ports up, the front panel and the two traffic rates beside it, each with its 24 h curve; a detail button (`zoom`) switches to the full card and back. On a narrow card the rates go under the panel.
- **Port names** (`port_names`, a list in port order or a map): under the drawn port and in its tooltip.
- **Watched ports** (`watched_ports`): red when they lose their link.
- **Ports up out of all** next to the status: *Online · 6/8*.
- **Traffic rates**: a byte counter now shows its rate (from its last two states, or its last 5-minute statistics until then) with its total under it, and its last 24 hours drawn behind (`show_history`).
- New editor fields for all of these, translated in every language.

### Changes
- A port without link is grey (nothing plugged in), no longer red; set `watched_ports` for the ports whose loss is an alarm.
- Drawn front panels have square corners (1 px) and are no longer clipped by a rounded frame (the feet of the GS308T show whole); a custom `image` keeps its rounded frame.

## 1.8.8 - 2026-11-04

### Documentation
- README: images and links use absolute URLs, so the screenshots, icons, badges and links display in HACS (relative paths broke there).
- README: screenshots get a display size, so cards no longer show oversized in HACS and on GitHub.

## 1.8.7 - 2026-11-04

### What's new
- Added Romanian, Danish, Swedish, Bulgarian, Russian, Ukrainian, Hungarian, Slovak, Czech, Slovenian, Latvian and Greek translations: `ro`, `da`, `sv`, `bg`, `ru`, `uk`, `hu`, `sk`, `cs`, `sl`, `lv` and `el`, picked automatically from the Home Assistant language or set with `language`.

## 1.8.6 - 2026-11-01

### Fixes
- On a narrow card the status pill no longer hides the switch name: the name keeps at least a few characters, and when the pill's whole text ("Unavailable", "Niedostępny") no longer fits beside them, the pill moves under the name instead of being cut. It is only shortened with an ellipsis when even that line is too short; its full text stays in the tooltip and for screen readers.
- The card can no longer be made narrower than 8 of the 12 columns in the Sections view: at 6 columns of a narrow section, the name and the status pill slid under the power toggle.
- Serbian (Cyrillic): the uptime reads "12д 16ч 15мин" instead of the Latin "12d 16h 15min".
- An unavailable or unknown uptime sensor shows its state as Home Assistant translates it, instead of a dash.
- Traffic tile labels wrap onto a second line instead of being cut ("Ruch przychodzący", "Eingehender Datenverkehr" in two tiles side by side).

### Maintenance
- README: the visual editor is translated into every supported language, not only English, French, German and Spanish.
- The screenshot script only rewrites a screenshot whose pixels changed, so a different PNG encoder no longer produces a commit of identical-looking images.

## 1.8.5 - 2026-11-01

### What's new
- Added Italian, Dutch, European Portuguese and Polish translations: `it`, `nl`, `pt` and `pl`, picked automatically from the Home Assistant language (Brazilian Portuguese uses `pt`) or set with `language`.

## 1.8.4 - 2026-11-01

### What's new
- Added Serbian (Cyrillic and Latin) translations: `sr` and `sr-Latn`, picked automatically from the Home Assistant language or set with `language`.

## 1.8.3 - 2026-10-29

### Maintenance
- Translations: removed an unused editor label ("General" section) from all four languages. No visible change.

## 1.8.2 - 2026-10-29

### Fixes
- An empty YAML key (`port_pattern:` with no value) or a numeric `port_pattern` no longer replaces the card with a "Cannot read properties of null" error: an empty key keeps its default value, and a number is used as text.

## 1.8.1 - 2026-10-29

### Fixes
- The power toggle no longer bounces back to its old position after a click on switches that report their new state a moment after the command (MQTT, cloud or polled SNMP switches). It is redrawn from the real state at once when the command fails, and after 2 seconds when the switch kept its state.
- A `status_entity` that no longer exists in Home Assistant (renamed or deleted) shows a grey header and a question-mark status pill, instead of taking the connectivity colour (green when connected) with an alert icon.

### Maintenance
- README: the status colours mention the grey `unavailable` / `unknown` / missing states, and the Online / Idle label follows the `language` option.

## 1.8.0 - 2026-10-29

### Fixes
- The admin `url` no longer opens an external site through a relative path containing `\`, a tab or a newline (`/\evil.com`, `/<tab>/evil.com`), which browsers read as `//evil.com`.
- Traffic tiles: an `unavailable` / `unknown` sensor reads as Home Assistant shows it instead of "unavailable MB", and values in other units (`kB/s`, `Mbit/s`…) are rounded and localized by Home Assistant.
- Ports, the header icon, the power LED and the status / connectivity chips are grey when their entity is `unavailable` or `unknown`, instead of red as if the switch or the port were down. The connectivity chip shows a question-mark icon in that case.
- The power toggle no longer stays visually flipped when the service call succeeds but the switch keeps its state.
- Editor helpers read "Default: 8" in English, German and Spanish (the French spacing "Default : 8" is kept for French only).
- Non-numeric `port_start` / `port_step` / `port_bottom` in YAML fall back to their defaults (with a console warning) instead of misplacing the ports.

### Changes
- Header status pill on the right of the header, on the title's line (left of the power toggle), like the other juju35 cards: it shows `status_entity`, or `connectivity_entity` when no status is set; the remaining chips stay under the header.
- New `language` option (and editor field) to force the card language: `en`, `fr`, `de` or `es`; unset, the Home Assistant language is used as before.

### Maintenance
- README: language support, editor sections, grey unavailable states and the header layout documented. CI: the Screenshots job fails clearly when apt fails three times and time-boxes the Chromium download; Biome no longer runs twice in the Lint workflow; when the Screenshots job pushes refreshed captures (with `GITHUB_TOKEN`, which triggers no `pull_request` run), it re-runs Lint, Validate and HACS on the branch through `workflow_dispatch`, so the PR's last commit has its checks.

## 1.7.0 - 2026-10-28

### Changes
- German and Spanish translations: the card and its visual editor follow a German (`de`) or Spanish (`es`) dashboard language, including the Online / Idle status chip.

## 1.6.1 - 2026-10-28

### Fixes
- The admin `url` no longer accepts protocol-relative links (`//host`): relative paths must start with a single `/`, so the card can't be made to open an external site.
- The card redraws when only a traffic sensor's unit or the header entity's friendly name changes.
- A failed power toggle service call now redraws the card, so the toggle no longer stays visually flipped.
- The power toggle is disabled when the switch entity is `unknown`, as it already was when `unavailable`.
- Less work on each Home Assistant update: the watched entities and the config part of the render key are computed once per configuration.

### Maintenance
- Repository renamed to `ha-switch-card`: README, badges, "Add to HACS" buttons, HACS install URL and the card's documentation URL updated.
- CI: releases gated on the tests, Screenshots workflow, `hacs/action` pinned to a release tag, npm Dependabot updates, unused ruff tooling removed. README no longer repeats the top screenshots. Nothing changes for users.

## 1.6.0 - 2026-10-26

### Fixes
- The admin `url` opened when tapping the device is now restricted to `http(s)` links and relative paths; a `javascript:` or `data:` URL set in the YAML config is no longer opened.

## 1.5.0
### Changes
- Header icon badge sized like the other cards: 40 px round badge, 24 px icon, 16 % tint of the status color.
- `online_state` / `idle_state` no longer default to the French `En ligne` / `Inactif` only: unset, a status of `Online` or `En ligne` (`Idle` or `Inactif`) matches, case-insensitively, so existing configs keep working and English sensors need no setting. A set value is also compared case-insensitively. The status chip shows Online / Idle in the dashboard language (English or French) instead of the raw sensor value; other states are shown as Home Assistant formats them.
- Header geometry: the chips start 8 px under the header (was 10 px); icon badge 12 px from the top and left edges, power toggle at the right edge as before.

## 1.4.0

### Changes
- The Netgear GS308T (`model: gs308t`) is drawn instead of shown as a photo: black front panel with its two groups of four ports in a silver bezel, the link LED at the top-left corner of each port (lit when the port is up, off when it is down), the power LED (status color) and the reset button. Ports and LEDs come from the same grid, so they stay aligned at any card width; the port numbers sit under each port. The bundle drops from about 54 KB to 31 KB.

### Maintenance
- Test for the alignment of the ports and LEDs (8 in all); GS308T screenshot regenerated.

## 1.3.1

### Fixes
- Configuration warnings are logged once instead of again on every keystroke in the visual editor.
- Keyboard focus stays on the focused port, tile or chip when the card updates.
- The header icon and the device picture (with `url`) can be reached and opened from the keyboard.

### Maintenance
- Screenshot script renders each capture in a fresh page; duplication checks no longer scan the tests. Nothing changes for users.

## 1.3.0

### Changes
- Configuration checks: a `port_pattern` without `{n}`, `ports` above 52 or a `model` drawing fewer ports than `ports` now log a warning in the browser console; the card still renders as before.
- Keyboard access: ports, traffic tiles and chips can be focused and opened with Enter / Space, like a click.
- README example in English, with `mdi:switch` and `http://switch.local`; `online_state` / `idle_state` are explained as values of `status_entity` (their defaults `En ligne` / `Inactif` are unchanged).

### Fixes
- The visual editor no longer redraws its form on every Home Assistant state change while editing.
- An invalid `ports` value no longer stops port updates: the watched ports are the drawn ones (8 by default).

### Maintenance
- CI hardening: actions pinned by commit SHA, read-only workflow token, monthly Dependabot updates, duplication findings annotated in pull requests.
- Unit tests (`npm test`) run in CI; `package-lock.json` version synced. Nothing changes for users.

## 1.2.2

### Maintenance
- Tooling only, no functional change: Biome linting, pre-commit and a Lint CI (duplication checks). Card source modernized (optional chaining, template literals), identical behavior.

## 1.2.1

### Fixes
- The uptime pill is readable in dark mode: it uses the theme's secondary text color instead of the disabled one, which was too dim on a dark card.

## 1.2.0

### Changes
- More compact layout with the same information, like the other ha-* cards: 12 px card padding, 36 px header icon, 16 px name and 12 px subtitle, 11 px pills, tighter tiles and sections.
- Lower traffic tiles; the switch front keeps its size.

## 1.1.3

### Changes
- HACS now asks for Home Assistant 2024.8 or later, the version that brought the sections view the card supports; the README says so under **Prerequisites**.
- README: **Add to HACS** button in the installation steps, as in the other ha-* repositories.

## 1.1.2

### Maintenance
- Merged branches are deleted automatically (new `cleanup-branches` workflow). Nothing changes for users.

## 1.1.1

### Development
- The built card is no longer committed in `dist/`: CI builds it on every push, and the release workflow builds it and attaches it to the release, which is where HACS downloads it from. Nothing changes for users.

## 1.1.0

### Changes
- The generic front panel follows the Home Assistant theme: its body, vents and port slots are derived from the card and text colors, so it no longer stays dark in a light theme.
- Status, port, toggle and traffic colors come from the theme (`--success-color`, `--warning-color`, `--error-color`, `--info-color`) with the Home Assistant defaults as fallbacks.
- Header, chips and traffic tiles aligned with the other ha-* cards: 40px icon, name 18px, tinted status chips, tiles on the secondary background.
- Uptime reads "12d 16h" in English ("12j 16h" in French).

### Development
- The card source moves to `src/ha-switch-card.js`; `npm run build` stamps the version from `package.json` into `dist/ha-switch-card.js`, and CI checks that `dist/` is up to date.
- `npm run screenshots` renders the README screenshots (light, dark and GS308T) into `screenshots/` (was `docs/`).
- Releases are now published from `CHANGELOG.md`, added in this version, when `version` in `package.json` has no tag yet, like the other ha-* repositories (Release Drafter removed).
- Issue templates and stale workflow; HACS name "Network Switch Card", like the other "… Card" repositories.

## 1.0.0

### What's new
- First release: header with status-colored icon and power toggle; connectivity, status and uptime chips; live per-port state on the device; incoming / outgoing traffic.
- Built-in generic front panel (1–52 ports) or Netgear GS308T (S350) photo, or a custom image with an adjustable port overlay.
- Visual editor, French and English.
