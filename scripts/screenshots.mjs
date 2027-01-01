// Renders the card with mock data and saves the README screenshots, plus one looping GIF per animated header
// (traffic flow) — the GIFs need ffmpeg on PATH.
// Usage: npm run build && npm run screenshots
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { samePixels } from "./png.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const cardJs = readFileSync(`${root}dist/ha-switch-card.js`, "utf8");

const THEMES = {
  light: {
    "--primary-background-color": "#e8eaed",
    "--secondary-background-color": "#ececec",
    "--card-background-color": "#ffffff",
    "--primary-text-color": "#212121",
    "--secondary-text-color": "#727272",
    "--disabled-text-color": "#bdbdbd",
    "--divider-color": "rgba(0,0,0,.12)",
  },
  dark: {
    "--primary-background-color": "#111111",
    "--secondary-background-color": "#282828",
    "--card-background-color": "#1c1c1c",
    "--primary-text-color": "#e1e1e1",
    "--secondary-text-color": "#9b9b9b",
    "--disabled-text-color": "#6f6f6f",
    "--divider-color": "rgba(225,225,225,.12)",
  },
};
const COMMON = {
  "--primary-color": "#03a9f4",
  "--info-color": "#039be5",
  "--success-color": "#43a047",
  "--warning-color": "#ffa600",
  "--error-color": "#db4437",
  "--text-primary-color": "#ffffff",
};

// Minimal stand-ins for Home Assistant's <ha-card> and <ha-icon> (Material Design Icons paths below).
const haElements = (icons) => `
const ICONS = ${JSON.stringify(icons)};
customElements.define("ha-card", class extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" }).innerHTML =
      "<style>:host{display:block;background:var(--card-background-color);border-radius:12px;" +
      "border:1px solid var(--divider-color);color:var(--primary-text-color);overflow:hidden}</style><slot></slot>";
  }
});
customElements.define("ha-icon", class extends HTMLElement {
  static get observedAttributes() { return ["icon"]; }
  connectedCallback() { this._draw(); }
  attributeChangedCallback() { this._draw(); }
  _draw() {
    const path = ICONS[(this.getAttribute("icon") || "").replace("mdi:", "")] || "";
    this.style.display = "inline-flex";
    this.innerHTML = '<svg viewBox="0 0 24 24" style="width:var(--mdc-icon-size,24px);height:var(--mdc-icon-size,24px);fill:currentColor"><path d="' + path + '"/></svg>';
  }
});`;

const pageHtml = (theme, width) => `<!doctype html><html><head><meta charset="utf-8">
<style>
  :root { ${Object.entries({ ...THEMES[theme], ...COMMON }).map(([k, v]) => `${k}:${v};`).join("")} }
  body { margin: 0; padding: 16px; background: var(--primary-background-color); color: var(--primary-text-color);
         font-family: Roboto, "Segoe UI", Helvetica, Arial, sans-serif; width: ${width}px; }
</style></head><body><div id="root"></div></body></html>`;

// A fresh page with the card of shot { type, theme, width, config, hass?, after? } mounted (a fresh page per shot:
// re-running the scripts in the same realm would redeclare their globals). extra: more stand-in elements, as script source.
async function openCard(browser, s, { icons = {}, hass = {}, extra = "" } = {}) {
  const page = await browser.newPage({ deviceScaleFactor: 2, viewport: { width: 1000, height: 2000 } });
  page.on("pageerror", (err) => console.error(`${s.file}: ${err.message}`));
  await page.setContent(pageHtml(s.theme, s.width));
  await page.addScriptTag({ content: haElements(icons) + extra });
  await page.addScriptTag({ content: cardJs });
  await page.evaluate(
    ({ type, config, hass, dark }) => {
      const el = document.createElement(type);
      el.setConfig({ type: `custom:${type}`, ...config });
      el.hass = { states: {}, entities: {}, devices: {}, language: "en", locale: { language: "en" },
                  themes: { darkMode: dark }, callService: async () => {}, callWS: window.__ws || (async () => ({})),
                  ...(window.formatEntityState ? { formatEntityState: window.formatEntityState } : {}), ...hass };
      document.getElementById("root").appendChild(el);
    },
    { type: s.type, config: s.config || {}, hass: { ...hass, ...(s.hass || {}) }, dark: s.theme === "dark" }
  );
  if (s.after) await s.after(page);
  await page.waitForTimeout(400);
  return page;
}

// --disable-partial-raster: redraw whole tiles, so anti-aliased edges do not depend on the frames drawn before.
const launch = () =>
  chromium.launch({ args: ["--disable-partial-raster"], ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });

// Renders each shot { file, type, theme, width, config, hass?, after? } into screenshots/<file>.png.
export async function render(shots, opts = {}) {
  const browser = await launch();
  for (const s of shots) {
    const page = await openCard(browser, s, opts);
    // The card plus the 16px page padding around it, on the theme background.
    const box = await page.locator("#root").boundingBox();
    const png = await page.screenshot({
      clip: { x: 0, y: 0, width: s.width + 32, height: Math.ceil(box.height) + 32 },
      animations: "disabled",
    });
    await page.close();
    const path = `${root}screenshots/${s.file}.png`;
    // Only rewrite a screenshot whose pixels changed: a new encoder (zlib, runner image) alone must not
    // produce a commit with byte-different but identical-looking images.
    if (existsSync(path) && samePixels(readFileSync(path), png)) {
      console.log(`screenshots/${s.file}.png (unchanged)`);
      continue;
    }
    writeFileSync(path, png);
    console.log(`screenshots/${s.file}.png`);
  }
  await browser.close();
}

// Records the header of each gif { file, type, theme, width, config, seconds } into screenshots/<file>.gif (needs
// ffmpeg on PATH): every animation of the page and of every shadow root is paused and stepped frame by frame, so the
// GIF is the same whatever the machine's speed, and `seconds` is a whole number of every rhythm, so it loops seamlessly.
export async function recordGifs(gifs, opts = {}, fps = 12) {
  const browser = await launch();
  for (const g of gifs) {
    const page = await openCard(browser, g, opts);
    // The banner only, with a few pixels of the page around it.
    const b = await page.evaluate(() => {
      const r = document.querySelector("#root").firstElementChild.shadowRoot.querySelector(".banner").getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    });
    const clip = { x: Math.floor(b.x) - 4, y: Math.floor(b.y) - 4, width: Math.ceil(b.width) + 8, height: Math.ceil(b.height) + 8 };
    const dir = mkdtempSync(join(tmpdir(), "hs-frames-"));
    const frames = Math.round(fps * g.seconds);
    for (let i = 0; i < frames; i++) {
      await page.evaluate((t) => {
        // The document's and every shadow root's animations (nested roots included): a root's getAnimations() also
        // returns those of ::before / ::after, which an element's own getAnimations() leaves out.
        const all = new Set();
        const walk = (root) => {
          for (const a of root.getAnimations()) all.add(a);
          for (const el of root.querySelectorAll("*")) if (el.shadowRoot) walk(el.shadowRoot);
        };
        walk(document);
        for (const a of all) {
          a.pause();
          a.currentTime = t;
        }
      }, (i * 1000) / fps);
      await page.screenshot({ path: join(dir, `f${String(i).padStart(3, "0")}.png`), clip });
    }
    await page.close();
    const path = `${root}screenshots/${g.file}.gif`;
    const fresh = join(dir, "out.gif");
    // Deterministic GIF: one palette computed from all the frames and an ordered (Bayer) dither, no random dithering;
    // drawn at 1x (half the 2x frames) to stay small.
    execFileSync("ffmpeg", [
      "-y", "-loglevel", "error", "-framerate", String(fps), "-i", join(dir, "f%03d.png"),
      "-vf", `scale=${clip.width}:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96[p];[b][p]paletteuse=dither=bayer:bayer_scale=4`,
      "-loop", "0", fresh,
    ]);
    const changed = !existsSync(path) || gifHash(fresh) !== gifHash(path);
    if (changed) copyFileSync(fresh, path);
    rmSync(dir, { recursive: true });
    console.log(`screenshots/${g.file}.gif${changed ? "" : " (unchanged)"}`);
  }
  await browser.close();
}

// A GIF's decoded frames, as ffmpeg's per-frame checksums of the RGBA pixels: a new encoder build alone (other
// palette order, other bytes) does not count as a change.
const gifHash = (file) =>
  execFileSync("ffmpeg", ["-loglevel", "error", "-i", file, "-pix_fmt", "rgba", "-f", "framemd5", "-"], { encoding: "utf8" })
    .split("\n").filter((l) => l && !l.startsWith("#")).join("\n");

const icons = {
  "switch": "M13,18H14A1,1 0 0,1 15,19H22V21H15A1,1 0 0,1 14,22H10A1,1 0 0,1 9,21H2V19H9A1,1 0 0,1 10,18H11V16H8A1,1 0 0,1 7,15V3A1,1 0 0,1 8,2H16A1,1 0 0,1 17,3V15A1,1 0 0,1 16,16H13V18M13,6H14V4H13V6M9,4V6H11V4H9M9,8V10H11V8H9M9,12V14H11V12H9Z",
  "network-outline": "M15,20A1,1 0 0,0 14,19H13V17H17A2,2 0 0,0 19,15V5A2,2 0 0,0 17,3H7A2,2 0 0,0 5,5V15A2,2 0 0,0 7,17H11V19H10A1,1 0 0,0 9,20H2V22H9A1,1 0 0,0 10,23H14A1,1 0 0,0 15,22H22V20H15M7,15V5H17V15H7Z",
  "network-off-outline": "M1.04,5.27L5,9.23V15A2,2 0 0,0 7,17H11V19H10A1,1 0 0,0 9,20H2V22H9A1,1 0 0,0 10,23H14A1,1 0 0,0 15,22H17.77L19.77,24L21.04,22.72L2.32,4L1.04,5.27M7,11.23L10.77,15H7V11.23M15,20A1,1 0 0,0 14,19H13V17.23L15.77,20H15M22,20V21.14L20.86,20H22M7,6.14L5.14,4.28C5.43,3.53 6.16,3 7,3H17A2,2 0 0,1 19,5V15C19,15.85 18.47,16.57 17.72,16.86L15.86,15H17V5H7V6.14Z",
  "check-circle": "M12 2C6.5 2 2 6.5 2 12S6.5 22 12 22 22 17.5 22 12 17.5 2 12 2M10 17L5 12L6.41 10.59L10 14.17L17.59 6.58L19 8L10 17Z",
  "minus-circle": "M17,13H7V11H17M12,2A10,10 0 0,0 2,12A10,10 0 0,0 12,22A10,10 0 0,0 22,12A10,10 0 0,0 12,2Z",
  "alert-circle": "M13,13H11V7H13M13,17H11V15H13M12,2A10,10 0 0,0 2,12A10,10 0 0,0 12,22A10,10 0 0,0 22,12A10,10 0 0,0 12,2Z",
  "clock-outline": "M12,20A8,8 0 0,0 20,12A8,8 0 0,0 12,4A8,8 0 0,0 4,12A8,8 0 0,0 12,20M12,2A10,10 0 0,1 22,12A10,10 0 0,1 12,22C6.47,22 2,17.5 2,12A10,10 0 0,1 12,2M12.5,7V12.25L17,14.92L16.25,16.15L11,13V7H12.5Z",
  "arrow-down-bold": "M9,4H15V12H19.84L12,19.84L4.16,12H9V4Z",
  "arrow-up-bold": "M15,20H9V12H4.16L12,4.16L19.84,12H15V20Z",
  "arrow-expand": "M10,21V19H6.41L10.91,14.5L9.5,13.09L5,17.59V14H3V21H10M14.5,10.91L19,6.41V10H21V3H14V5H17.59L13.09,9.5L14.5,10.91Z",
  "arrow-collapse": "M19.5,3.09L15,7.59V4H13V11H20V9H16.41L20.91,4.5L19.5,3.09M4,13V15H7.59L3.09,19.5L4.5,20.91L9,16.41V20H11V13H4Z",
  "ethernet": "M7,15H9V18H11V15H13V18H15V15H17V18H19V9H15V6H9V9H5V18H7V15M4.38,3H19.63C20.94,3 22,4.06 22,5.38V19.63A2.37,2.37 0 0,1 19.63,22H4.38C3.06,22 2,20.94 2,19.63V5.38C2,4.06 3.06,3 4.38,3Z",
  "cpu-64-bit": "M9,3V5H7A2,2 0 0,0 5,7V9H3V11H5V13H3V15H5V17A2,2 0 0,0 7,19H9V21H11V19H13V21H15V19H17A2,2 0 0,0 19,17V15H21V13H19V11H21V9H19V7A2,2 0 0,0 17,5H15V3H13V5H11V3M8,9H11.5V10.5H8.5V11.25H10.5A1,1 0 0,1 11.5,12.25V14A1,1 0 0,1 10.5,15H8A1,1 0 0,1 7,14V10A1,1 0 0,1 8,9M12.5,9H14V11H15.5V9H17V15H15.5V12.5H12.5M8.5,12.75V13.5H10V12.75",
  "memory": "M17,17H7V7H17M21,11V9H19V7C19,5.89 18.1,5 17,5H15V3H13V5H11V3H9V5H7C5.89,5 5,5.89 5,7V9H3V11H5V13H3V15H5V17A2,2 0 0,0 7,19H9V21H11V19H13V21H15V19H17A2,2 0 0,0 19,17V15H21V13H19V11M13,13H11V11H13M15,9H9V15H15V9Z",
  "flash": "M7,2V13H10V22L17,10H13L17,2H7Z",
  "thermometer": "M15 13V5A3 3 0 0 0 9 5V13A5 5 0 1 0 15 13M12 4A1 1 0 0 1 13 5V8H11V5A1 1 0 0 1 12 4Z",
  "lan-disconnect": "M4,1C2.89,1 2,1.89 2,3V7C2,8.11 2.89,9 4,9H1V11H13V9H10C11.11,9 12,8.11 12,7V3C12,1.89 11.11,1 10,1H4M4,3H10V7H4V3M14,13C12.89,13 12,13.89 12,15V19C12,20.11 12.89,21 14,21H11V23H23V21H20C21.11,21 22,20.11 22,19V15C22,13.89 21.11,13 20,13H14M3.88,13.46L2.46,14.88L4.59,17L2.46,19.12L3.88,20.54L6,18.41L8.12,20.54L9.54,19.12L7.41,17L9.54,14.88L8.12,13.46L6,15.59L3.88,13.46M14,15H20V19H14V15Z",
  "power": "M16.56,5.44L15.11,6.89C16.84,7.94 18,9.83 18,12A6,6 0 0,1 12,18A6,6 0 0,1 6,12C6,9.83 7.16,7.94 8.88,6.88L7.44,5.44C5.36,6.88 4,9.28 4,12A8,8 0 0,0 12,20A8,8 0 0,0 20,12C20,9.28 18.64,6.88 16.56,5.44M13,3H11V13H13"
};

// Home Assistant (2024.8+, the card's minimum) translates states through hass.formatEntityState:
// a connectivity binary_sensor reads "Connected", not the raw "on". Functions do not survive
// page.evaluate's serialization, so the formatter is defined in the page and picked up by render().
const formatter = `
window.formatEntityState = (st) => {
  const common = { unavailable: "Unavailable", unknown: "Unknown" };
  if (common[st.state]) return common[st.state];
  if (st.entity_id.startsWith("binary_sensor.")) {
    const names = { connectivity: { on: "Connected", off: "Disconnected" } }[st.attributes?.device_class] || { on: "On", off: "Off" };
    return names[st.state] ?? st.state;
  }
  const unit = st.attributes?.unit_of_measurement;
  return unit ? st.state + " " + unit : st.state;
};`;

// Stand-in for Home Assistant's <ha-switch> toggle.
const extra = formatter + `
customElements.define("ha-switch", class extends HTMLElement {
  set checked(v) { this._c = v; this._draw(); }
  get checked() { return this._c; }
  connectedCallback() { this._draw(); }
  _draw() {
    const on = this._c !== false;
    this.innerHTML = '<span style="display:inline-block;width:36px;height:14px;border-radius:7px;position:relative;background:' +
      (on ? "var(--success-color)" : "var(--error-color)") + '"><span style="position:absolute;top:-3px;' + (on ? "right:-2px" : "left:-2px") +
      ';width:20px;height:20px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.4)"></span></span>';
  }
});`;

const state = (entity_id, s, attributes = {}) => [entity_id, { entity_id, state: s, attributes }];
const ports = (up) => Array.from({ length: 8 }, (_, i) => state(`sensor.switch_port_${i + 1}_status`, up.includes(i + 1) ? "1" : "2"));
const states = Object.fromEntries([
  state("switch.office_switch", "on"),
  state("sensor.office_switch_status", "Online"),
  state("binary_sensor.office_switch_connectivity", "on", { device_class: "connectivity" }),
  state("sensor.office_switch_uptime", "109530000"),
  state("sensor.office_switch_in", "184412876800", { unit_of_measurement: "B" }),
  state("sensor.office_switch_out", "39728447488", { unit_of_measurement: "B" }),
  ...ports([1, 2, 3, 5, 6, 8]),
]);
const config = {
  name: "Office switch",
  subtitle: "Netgear GS308T",
  switch_entity: "switch.office_switch",
  status_entity: "sensor.office_switch_status",
  connectivity_entity: "binary_sensor.office_switch_connectivity",
  uptime_entity: "sensor.office_switch_uptime",
  traffic_in_entity: "sensor.office_switch_in",
  traffic_out_entity: "sensor.office_switch_out",
  port_names: ["NAS", "Box", "", "", "AP", "", "TV", ""],
  watched_ports: [7],
};
// Recorder statistics of the byte counters: 5-minute changes over a day (quiet night, busy evening), so the rates
// and their 24 h curves show.
const ws = `window.__ws = async (msg) => Object.fromEntries((msg.statistic_ids || []).map((id, k) => [id,
  Array.from({ length: 288 }, (_, i) => ({ start: Date.now() - (288 - i) * 300000, change: 300 * (k ? 0.15 : 1) * 1048576 * (2 + 14 * Math.exp(-((i - 240) ** 2) / 900) + 6 * Math.exp(-((i - 110) ** 2) / 400) + Math.sin(i * 0.12 + k) ** 2) }))]));`;
const hass = { states };
// The switch offline (turned off, status Offline, link lost): its port sensors still report their last link, but the
// card draws every port off.
const offline = { states: { ...states, ...Object.fromEntries([
  state("switch.office_switch", "off"),
  state("sensor.office_switch_status", "Offline"),
  state("binary_sensor.office_switch_connectivity", "off", { device_class: "connectivity" }),
]) } };
// A UniFi switch (`device_id`), as its integration describes it: 16 ports, each a child device, found by the card.
const UNIFI_MAC = "00:00:00:00:01:01";
const unifiPorts = { 1: [1000, "4.1"], 3: [1000, "6.3"], 5: [100, "5.2"], 7: [1000, null], 9: [2500, null], 11: [0, "0"], 14: [0, null], 15: [1000, null] };
// The uptime is a boot date in Home Assistant; a fixed duration here, so that the captures do not change every day.
const unifiEntities = [
  ["sensor.usw_pro_state", "usw", "device_state", "connected", { device_class: "enum" }],
  ["sensor.usw_pro_uptime", "usw", undefined, "109530000", { device_class: "uptime" }],
  ["sensor.usw_pro_temperature", "usw", undefined, "35", { device_class: "temperature", unit_of_measurement: "°C" }],
  ...Object.entries(unifiPorts).flatMap(([n, [speed, poe]]) => [
    [`sensor.usw_pro_port_${n}_link_speed`, `port${n}`, "port_link_speed", String(speed), { device_class: "data_rate", unit_of_measurement: "Mbit/s" }],
    ...(poe ? [[`sensor.usw_pro_port_${n}_poe_power`, `port${n}`, "port_poe_power", poe, { device_class: "power", unit_of_measurement: "W" }]] : []),
  ]),
];
const unifi = {
  devices: {
    usw: { id: "usw", name: "USW Pro 16 PoE", identifiers: [], parent_device_id: null },
    ...Object.fromEntries(Array.from({ length: 16 }, (_, i) => [`port${i + 1}`, { id: `port${i + 1}`, name: `Port ${i + 1}`, identifiers: [["unifi", `port-${UNIFI_MAC}_${i + 1}`]], parent_device_id: "usw" }])),
  },
  entities: Object.fromEntries(unifiEntities.map(([entity_id, device_id, translation_key]) => [entity_id, { entity_id, device_id, translation_key, platform: "unifi" }])),
  states: Object.fromEntries(unifiEntities.map(([id, , , s, attributes]) => state(id, s, attributes))),
};
// A switch of SNMP Device (`device_id`), as its integration describes it: 8 ports on the switch's own device.
const snmpPorts = { 1: [1000, null, 1840, 312], 2: [1000, "NAS", 912, 1610], 3: [100, "Printer", 0.4, 1.2], 5: [1000, null, 42, 118], 8: [1000, "AP", 64, 388] };
const snmpEntities = [
  ["binary_sensor.lab_switch_online", "online", "Online", "on", { device_class: "connectivity" }],
  ["sensor.lab_switch_last_restart", "last_restart", "Last restart", "109530000", {}],
  ["sensor.lab_switch_cpu_usage", "cpu", "CPU usage", "14", { unit_of_measurement: "%" }],
  ["sensor.lab_switch_memory_usage", "memory", "Memory usage", "46", { unit_of_measurement: "%" }],
  ["sensor.lab_switch_temperature", undefined, "Temperature", "41", { device_class: "temperature", unit_of_measurement: "°C" }],
  ...Array.from({ length: 8 }, (_, i) => i + 1).flatMap((n) => {
    const [speed, alias, rx, tx] = snmpPorts[n] || [];
    const rate = (key, name, v) => [`sensor.lab_switch_port_${n}_${name}_rate`, `${key}_rate`, `Port ${n} ${name} rate`, String(v), { device_class: "data_rate", unit_of_measurement: "kB/s" }];
    return [
      [`binary_sensor.lab_switch_port_${n}`, "link", `Port ${n}`, speed ? "on" : "off", { device_class: "connectivity", interface: `g${n}`, alias: alias ?? null, enabled: true, speed_mbps: speed ?? null }],
      ...(speed ? [rate("received", "receive", rx), rate("sent", "send", tx)] : []),
    ];
  }),
];
const snmp = {
  devices: { lab: { id: "lab", name: "Lab switch", manufacturer: "Netgear", model: "GS308T" } },
  entities: Object.fromEntries(snmpEntities.map(([entity_id, translation_key, name]) => [entity_id, { entity_id, device_id: "lab", translation_key, name, platform: "snmp_device" }])),
  states: Object.fromEntries(snmpEntities.map(([id, , , s, attributes]) => state(id, s, attributes))),
};
const snmpConfig = { device_id: "lab", uplink_port: 1, watched_ports: [6] };
const unifiConfig = { device_id: "usw", port_names: { 1: "AP", 5: "Camera", 9: "NAS" }, watched_ports: [14] };
// Presses the header's power button as a user would: the card asks for a confirmation first.
const turnOff = (page) => page.evaluate(() => document.querySelector("ha-switch-card").shadowRoot.querySelector(".pw").click());
// The mini card's expand button: its expanded view (the full card, without the front panel in the header).
// A mouse click (detail 1): the button does not keep the keyboard focus ring.
const expand = (page) =>
  page.evaluate(() =>
    document.querySelector("ha-switch-mini-card").shadowRoot.querySelector(".zoom")
      .dispatchEvent(new MouseEvent("click", { bubbles: true, composed: true, detail: 1 })));

await render(
  [
    { file: "card", type: "ha-switch-card", theme: "light", width: 460, config: { ...config, subtitle: "Generic" } },
    { file: "card-dark", type: "ha-switch-card", theme: "dark", width: 460, config: { ...config, subtitle: "Generic" } },
    { file: "card-gs308t", type: "ha-switch-card", theme: "light", width: 460, config: { ...config, model: "gs308t" } },
    { file: "card-gs308t-dark", type: "ha-switch-card", theme: "dark", width: 460, config: { ...config, model: "gs308t" } },
    { file: "card-confirm-off", type: "ha-switch-card", theme: "light", width: 460, config: { ...config, subtitle: "Generic" }, after: turnOff },
    { file: "card-confirm-off-dark", type: "ha-switch-card", theme: "dark", width: 460, config: { ...config, subtitle: "Generic" }, after: turnOff },
    { file: "mini-card", type: "ha-switch-mini-card", theme: "light", width: 380, config: { ...config, model: "gs308t" } },
    { file: "mini-card-dark", type: "ha-switch-mini-card", theme: "dark", width: 380, config: { ...config, model: "gs308t" } },
    // A phone: 6 columns of a section, then the narrowest mini card.
    { file: "mini-card-narrow", type: "ha-switch-mini-card", theme: "light", width: 240, config: { ...config, model: "gs308t" } },
    { file: "mini-card-narrow-dark", type: "ha-switch-mini-card", theme: "dark", width: 240, config: { ...config, model: "gs308t" } },
    { file: "mini-card-offline", type: "ha-switch-mini-card", theme: "light", width: 380, config: { ...config, model: "gs308t" }, hass: offline },
    { file: "mini-card-offline-dark", type: "ha-switch-mini-card", theme: "dark", width: 380, config: { ...config, model: "gs308t" }, hass: offline },
    { file: "mini-card-expanded", type: "ha-switch-mini-card", theme: "light", width: 380, config: { ...config, model: "gs308t" }, after: expand },
    { file: "mini-card-expanded-dark", type: "ha-switch-mini-card", theme: "dark", width: 380, config: { ...config, model: "gs308t" }, after: expand },
    { file: "card-unifi", type: "ha-switch-card", theme: "light", width: 460, config: unifiConfig, hass: unifi },
    { file: "card-unifi-dark", type: "ha-switch-card", theme: "dark", width: 460, config: unifiConfig, hass: unifi },
    { file: "mini-card-unifi", type: "ha-switch-mini-card", theme: "light", width: 380, config: unifiConfig, hass: unifi },
    { file: "mini-card-unifi-dark", type: "ha-switch-mini-card", theme: "dark", width: 380, config: unifiConfig, hass: unifi },
    { file: "card-snmp", type: "ha-switch-card", theme: "light", width: 460, config: snmpConfig, hass: snmp },
    { file: "card-snmp-dark", type: "ha-switch-card", theme: "dark", width: 460, config: snmpConfig, hass: snmp },
    { file: "mini-card-snmp", type: "ha-switch-mini-card", theme: "light", width: 380, config: snmpConfig, hass: snmp },
    { file: "mini-card-snmp-dark", type: "ha-switch-mini-card", theme: "dark", width: 380, config: snmpConfig, hass: snmp },
  ],
  { icons, hass, extra: extra + ws }
);

// The header's traffic flow: packets run along each lane at a pace dividing 4.8 s, and the network strip flows (1.6 s);
// 4.8 s holds a whole number of each, so the GIF loops seamlessly.
await recordGifs(
  [
    { file: "header-flow", type: "ha-switch-mini-card", theme: "light", width: 380, config: { ...config, model: "gs308t" }, seconds: 4.8 },
    { file: "header-flow-dark", type: "ha-switch-mini-card", theme: "dark", width: 380, config: { ...config, model: "gs308t" }, seconds: 4.8 },
    { file: "header-flow-full", type: "ha-switch-card", theme: "light", width: 460, config: { ...config, subtitle: "Generic" }, seconds: 4.8 },
    { file: "header-flow-full-dark", type: "ha-switch-card", theme: "dark", width: 460, config: { ...config, subtitle: "Generic" }, seconds: 4.8 },
  ],
  { icons, hass, extra: extra + ws }
);
