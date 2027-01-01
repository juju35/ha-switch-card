// A switch of SNMP Device (`device_id`): registries and states as juju35/ha-snmp-device makes them.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { loadCard } from "./load.mjs";
import { source } from "./source.mjs";

const NAMES = ["HaSwitchCard", "HaSwitchMiniCard", "HaSwitchCardEditor", "COLORS", "findSnmp", "snmpRate"];
const SW = "sw1";

// ports: { n: { up, speed, alias, name, object, rx, tx } }
function snmp(ports, { online = "on", device = {} } = {}) {
  const hass = { language: "en", states: {}, entities: {}, devices: { [SW]: { id: SW, name: "Office switch", model: "GS308T", ...device } } };
  const add = (entity_id, translation_key, name, state, attributes = {}) => {
    hass.entities[entity_id] = { entity_id, device_id: SW, platform: "snmp_device", name, ...(translation_key ? { translation_key } : {}) };
    hass.states[entity_id] = { entity_id, state: String(state), attributes };
  };
  add("binary_sensor.office_switch_online", "online", "Online", online, { device_class: "connectivity" });
  add("sensor.office_switch_last_restart", "last_restart", "Last restart", new Date(Date.now() - 90060000).toISOString(), { device_class: "timestamp" });
  add("sensor.office_switch_cpu_usage", "cpu", "CPU usage", 12.4, { unit_of_measurement: "%" });
  add("sensor.office_switch_cpu_temperature", null, "CPU temperature", 60, { device_class: "temperature", unit_of_measurement: "°C" });
  add("sensor.office_switch_temperature", null, "Temperature", 41, { device_class: "temperature", unit_of_measurement: "°C" });
  add("sensor.office_switch_poe_power", null, "PoE power", 25.5, { device_class: "power", unit_of_measurement: "W" });
  for (const [n, p] of Object.entries(ports)) {
    const base = p.object || `office_switch_port_${n}`;
    add(`binary_sensor.${base}`, "link", p.name || `Port ${n}`, p.up ? "on" : "off", { device_class: "connectivity", interface: p.interface || `GigabitEthernet${n}`, alias: p.alias ?? null, enabled: true, speed_mbps: p.up ? (p.speed ?? 1000) : null });
    // Taken over from YAML sensors: the entity ID is theirs, the name is not.
    add(`sensor.switch_${n}_in`, "received", `Port ${n} received`, 1e9, { device_class: "data_size", unit_of_measurement: "B" });
    add(`sensor.switch_${n}_out`, "sent", `Port ${n} sent`, 2e9, { device_class: "data_size", unit_of_measurement: "B" });
    if (p.rate) add(`sensor.${base}_receive_rate`, "received_rate", `Port ${n} receive rate`, p.rate, { device_class: "data_rate", unit_of_measurement: "kB/s" });
  }
  return hass;
}
const show = (cls, config, hass) => {
  const card = new cls();
  card.setConfig({ device_id: SW, ...config });
  card.hass = hass;
  return card;
};
const html = (card) => card.shadowRoot.innerHTML;
const portOf = (card, n) => {
  const m = [...html(card).matchAll(/<g class="port" ([^>]*)>\s*<title>Port (\d+)([^<]*)<\/title>[\s\S]*?<path [^>]*style="fill:([^"]+)"/g)].find((x) => Number(x[2]) === n);
  return m && { attrs: m[1], info: m[3], color: m[4] };
};
const PORTS = { 1: { up: true, rate: 1500 }, 2: {}, 3: { up: true, speed: 100, alias: "<i>AP</i>" }, 4: {}, 5: { up: true, name: "NAS" }, 6: {}, 7: {}, 8: {} };

test("SNMP Device: ports, colors, names, status, chips, all from the device", () => {
  const { HaSwitchCard, COLORS } = loadCard("ha-switch-card.js", NAMES);
  const card = show(HaSwitchCard, { watched_ports: [4] }, snmp(PORTS));
  const out = html(card);
  assert.match(out, /class="name">Office switch</);
  assert.match(out, /aria-label="Netgear GS308T"/, "the front panel of the model");
  assert.match(out, /title="on · 3\/8"/);
  assert.equal(portOf(card, 1).color, COLORS.green);
  assert.equal(portOf(card, 1).info, " · 1000 Mbit/s · ↓ 1.5 MB/s");
  assert.match(portOf(card, 1).attrs, /data-entity="binary_sensor\.office_switch_port_1"/);
  assert.equal(portOf(card, 2).color, COLORS.grey);
  assert.equal(portOf(card, 2).info, " · No link");
  assert.equal(portOf(card, 3).color, COLORS.orange);
  assert.equal(portOf(card, 3).info, " · &lt;i&gt;AP&lt;/i&gt; · 100 Mbit/s · expected 1000 Mbit/s");
  assert.equal(portOf(card, 4).color, COLORS.red);
  assert.match(portOf(card, 5).info, /^ · NAS · /);
  for (const chip of [/>1d 1h 1min</, />12 %</, />PoE 25.5 W</, />41 °C</]) assert.match(out, chip);
  assert.deepEqual([...out.matchAll(/data-key="port-(\d+)"/g)].map((m) => Number(m[1])), [1, 3, 4, 5]);
  assert.doesNotMatch(out, /class="hint"/);
  assert.match(html(show(HaSwitchCard, { model: "generic" }, snmp(PORTS))), /class="hs-vent"/, "a model written in the config wins");
});

test("SNMP Device: the uplink port gives the traffic, the options written win", () => {
  const { HaSwitchMiniCard } = loadCard("ha-switch-card.js", NAMES);
  const hass = snmp(PORTS);
  assert.doesNotMatch(html(show(HaSwitchMiniCard, { uplink_port: 0 }, hass)), /data-entity="sensor\.switch_/);
  const card = html(show(HaSwitchMiniCard, { uplink_port: 1 }, hass));
  assert.match(card, /data-entity="sensor\.switch_1_in"/);
  assert.match(card, /data-entity="sensor\.switch_1_out"/);
  assert.match(html(show(HaSwitchMiniCard, { uplink_port: 1, traffic_in_entity: "sensor.switch_2_in" }, hass)), /data-entity="sensor\.switch_2_in"/);
});

test("SNMP Device: a silent switch is drawn off, an unknown link is not a port down", () => {
  const { HaSwitchCard, COLORS } = loadCard("ha-switch-card.js", NAMES);
  const hass = snmp(PORTS, { online: "off" });
  for (const id of Object.keys(hass.states)) if (/port_\d$/.test(id)) hass.states[id] = { state: "unavailable", attributes: {} };
  const card = show(HaSwitchCard, { watched_ports: [1] }, hass);
  assert.equal(portOf(card, 1).color, COLORS.grey);
  assert.match(portOf(card, 1).info, /Speed unknown/);
  assert.match(html(card), /g-netdown/);
});

test("SNMP Device: a renamed port is placed by its interface, once it is known", () => {
  const { HaSwitchCard, findSnmp } = loadCard("ha-switch-card.js", NAMES);
  const hass = snmp({ 1: { up: true }, 2: {}, 3: { up: true, name: "Camera", object: "garden_camera" } });
  // An aggregate has a number too, which is not that of a port.
  hass.entities["binary_sensor.lag"] = { entity_id: "binary_sensor.lag", device_id: SW, platform: "snmp_device", translation_key: "link", name: "LAG 4" };
  hass.states["binary_sensor.lag"] = { state: "off", attributes: { interface: "LAG4" } };
  const known = hass.states["binary_sensor.garden_camera"];
  delete hass.states["binary_sensor.garden_camera"];
  const card = show(HaSwitchCard, {}, hass);
  assert.match(portOf(card, 3).info, /Speed unknown/);
  card.hass = { ...hass, states: { ...hass.states, "binary_sensor.garden_camera": known } };
  assert.match(portOf(card, 3).attrs, /garden_camera/);
  assert.match(portOf(card, 3).info, /^ · Camera · 1000/);
  assert.deepEqual([...findSnmp(card._hass, SW).ports.keys()], [1, 2, 3]);
});

test("SNMP Device: interfaces without port numbers are drawn in their order, by name", () => {
  const { HaSwitchCard } = loadCard("ha-switch-card.js", NAMES);
  const hass = snmp({ 1: { up: true, name: "eth10", object: "router_eth10", interface: "eth10" }, 2: { name: "eth2", object: "router_eth2", interface: "eth2" } }, { device: { model: "Router" } });
  for (const id of Object.keys(hass.entities)) if (/_(in|out)$/.test(id)) hass.entities[id].name = hass.entities[id].name.replace("Port 1", "eth10").replace("Port 2", "eth2");
  const card = show(HaSwitchCard, { uplink_port: 2 }, hass);
  assert.match(html(card), /data-entity="sensor\.switch_1_in"/);
  assert.match(portOf(card, 1).info, /^ · eth2 · No link/);
  assert.match(portOf(card, 2).info, /^ · eth10 · 1000/);
});

test("SNMP Device: rates in bytes/s, whatever their unit", () => {
  const { snmpRate } = loadCard("ha-switch-card.js", NAMES);
  const st = (state, unit_of_measurement) => ({ state, attributes: { unit_of_measurement } });
  assert.equal(snmpRate(st("1.5", "kB/s")), 1500);
  assert.equal(snmpRate(st("8", "Mbit/s")), 1e6);
  assert.equal(snmpRate(st("unavailable", "kB/s")), null);
  assert.equal(snmpRate(undefined), null);
});

test("SNMP Device: the editor offers the uplink port, not the UniFi hints", () => {
  const { HaSwitchCardEditor } = loadCard("ha-switch-card.js", NAMES);
  const fields = (hass) => {
    const ed = new HaSwitchCardEditor();
    ed._config = { device_id: SW };
    ed._hass = hass;
    return JSON.stringify(ed._schema({ sections: {}, units: {}, port: "Port" }));
  };
  const schema = fields(snmp(PORTS));
  assert.match(schema, /"uplink_port","selector":\{"number":\{"min":0,"max":8/);
  assert.doesNotMatch(schema, /show_hints|port_pattern/);
});

test("SNMP Device: the editor asks for the switch first, and says what it fills", () => {
  const { HaSwitchCard, HaSwitchCardEditor, HaSwitchMiniCardEditor, I18N } = loadCard("ha-switch-card.js", [...NAMES, "HaSwitchMiniCardEditor", "I18N"]);
  const hass = snmp(PORTS);
  hass.states["sensor.office_switch_last_restart"].attributes.friendly_name = "Office switch Last restart";
  const flat = (schema) => schema.flatMap((f) => [f.name, ...(f.schema ? flat(f.schema) : [])]);
  for (const Editor of [HaSwitchCardEditor, HaSwitchMiniCardEditor]) {
    const open = (config) => {
      const editor = new Editor();
      editor.setConfig({ type: "custom:ha-switch-card", ...config });
      editor.hass = hass;
      return { names: flat(editor._form.schema), says: (name) => editor._form.computeHelper({ name }) };
    };
    const picked = open({ device_id: SW, uplink_port: 1 });
    assert.equal(picked.names.slice(0, 3).join(), "device_id,uplink_port,name");
    assert.equal(new Set(picked.names.filter(Boolean)).size, picked.names.filter(Boolean).length);
    assert.ok(!picked.names.includes("uptime_unit"));
    // The same as the card uses.
    const card = show(HaSwitchCard, { uplink_port: 1 }, hass);
    for (const key of ["uptime_entity", "connectivity_entity", "traffic_in_entity", "traffic_out_entity"]) {
      const id = card._config[key];
      assert.ok(id, key);
      assert.equal(picked.says(key), `Default: ${hass.states[id]?.attributes?.friendly_name || id}`);
    }
    assert.equal(picked.says("uptime_entity"), "Default: Office switch Last restart");
    assert.equal(picked.says("model"), "Default: Netgear GS308T (S350)");
    assert.equal(open({ device_id: SW }).says("uplink_port"), "Default: 1");
    assert.equal(open({ device_id: SW, uplink_port: 0 }).says("traffic_in_entity"), undefined);
    // Without a switch: the fields of the YAML sensors, and nothing found.
    const plain = open({});
    assert.equal(plain.names.slice(0, 2).join(), "device_id,name");
    for (const f of ["port_pattern", "port_on_state", "uptime_unit"]) assert.ok(plain.names.includes(f), f);
    assert.equal(plain.says("uptime_entity"), undefined);
    assert.equal(plain.says("model"), `Default: ${I18N.en.generic}`);
    assert.equal(plain.says("uptime_unit"), `Default: ${I18N.en.units.timeticks}`);
    // A number of its own, picked over the boot time, still has a unit.
    hass.states["sensor.ticks"] = { state: "123456", attributes: {} };
    assert.ok(open({ device_id: SW, uptime_entity: "sensor.ticks" }).names.includes("uptime_unit"));
  }
});

test("SNMP Device: nothing to fill but the switch", () => {
  const { HaSwitchCard } = loadCard("ha-switch-card.js", NAMES);
  const count = (hass, n, rx, tx, unit = "B") => {
    for (const [id, v] of [[`sensor.switch_${n}_in`, rx], [`sensor.switch_${n}_out`, tx]]) hass.states[id] = { state: String(v), attributes: { unit_of_measurement: unit } };
  };
  const real = (device) => {
    const hass = snmp(PORTS, { device: { manufacturer: "Netgear", configuration_url: "http://192.0.2.1", ...device } });
    for (let n = 1; n <= 8; n++) count(hass, n, 0, 0);
    // The uplink (4) mirrors the others, whatever the unit picked for a sensor.
    count(hass, 2, 1.06e9, 4.13e9);
    count(hass, 4, 4.38, 1.14, "GB");
    return hass;
  };
  const card = show(HaSwitchCard, {}, real());
  assert.equal(card._config.uplink_port, 4);
  assert.equal(card._config.traffic_in_entity, "sensor.switch_4_in");
  assert.equal(card._config.subtitle, "Netgear GS308T");
  assert.match(html(card), /data-url="http:\/\/192\.0\.2\.1"/);
  // Kept while the card is shown, even if another port gets ahead.
  const later = real();
  later.entities = card._hass.entities;
  later.devices = card._hass.devices;
  count(later, 2, 9e9, 9e9);
  card.hass = later;
  assert.equal(card._config.traffic_in_entity, "sensor.switch_4_in");
  // Counters that come after the card is drawn.
  const idle = real();
  for (const n of [2, 4]) count(idle, n, "unavailable", "unavailable");
  const waiting = show(HaSwitchCard, {}, idle);
  assert.ok(!waiting._config.traffic_in_entity);
  waiting.hass = { ...idle, states: real().states };
  assert.equal(waiting._config.traffic_in_entity, "sensor.switch_4_in");
  // The port named so on the switch wins over the counters.
  const named = real();
  named.states["binary_sensor.office_switch_port_6"].attributes.alias = "Uplink to box";
  assert.equal(show(HaSwitchCard, {}, named)._config.uplink_port, 6);
  // What is written wins, 0 shows no traffic.
  const own = show(HaSwitchCard, { uplink_port: 0, subtitle: "Attic", url: "http://switch.local" }, real());
  assert.ok(!own._config.traffic_in_entity);
  assert.equal(own._config.subtitle, "Attic");
  assert.equal(own._config.url, "http://switch.local");
  // No link that could not be opened, no subtitle out of a whole description, no maker twice.
  const odd = show(HaSwitchCard, {}, real({ configuration_url: "javascript:alert(1)", model: "Linux box 6.1.0 #1 SMP PREEMPT Debian 6.1.99-1 x86_64" }));
  assert.ok(!odd._config.url && !odd._config.subtitle);
  assert.equal(show(HaSwitchCard, {}, real({ model: "Netgear GS308T" }))._config.subtitle, "Netgear GS308T");
});

test("a new card starts with the switch Home Assistant has, else as before", () => {
  const { HaSwitchCard, HaSwitchMiniCard } = loadCard("ha-switch-card.js", NAMES);
  for (const Card of [HaSwitchCard, HaSwitchMiniCard]) {
    const hass = snmp(PORTS);
    // A printer read over SNMP has one interface: not a switch.
    hass.devices.printer = { id: "printer", name: "Printer" };
    hass.entities = { "binary_sensor.eth0": { entity_id: "binary_sensor.eth0", device_id: "printer", platform: "snmp_device", translation_key: "link", name: "eth0" }, ...hass.entities };
    assert.equal(JSON.stringify(Card.getStubConfig(hass)), JSON.stringify({ device_id: SW }));
    assert.equal(Card.getStubConfig({ states: { "switch.lab": {} } }).switch_entity, "switch.lab");
  }
});

test("SNMP Device: the registry is read once, a VLAN without a number included", () => {
  const { HaSwitchCard } = loadCard("ha-switch-card.js", NAMES);
  const hass = snmp(PORTS);
  hass.entities["binary_sensor.vlan"] = { entity_id: "binary_sensor.vlan", device_id: SW, platform: "snmp_device", translation_key: "link", name: "CPU Interface" };
  hass.states["binary_sensor.vlan"] = { state: "on", attributes: { interface: "CPU Interface" } };
  let reads = 0;
  hass.entities = new Proxy(hass.entities, { ownKeys(o) {
    reads++;
    return Reflect.ownKeys(o);
  } });
  const card = show(HaSwitchCard, {}, hass);
  const first = reads;
  for (let i = 0; i < 10; i++) card.hass = { ...hass, states: { ...hass.states, "light.x": { state: String(i), attributes: {} } } };
  assert.equal(reads, first);
});

const browser = await import("playwright")
  .then(({ chromium }) => chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}))
  .catch((err) => {
    if (process.env.CI) throw err;
    return null;
  });
after(() => browser?.close());

test("SNMP Device: polls keep the height of the card, and write nothing when it shows the same", { skip: !browser && "no Chromium" }, async () => {
  for (const tag of ["ha-switch-card", "ha-switch-mini-card"])
    for (const width of [340, 460, 640]) {
      const page = await browser.newPage();
      await page.setContent(`<body style="margin:0"><div id="root" style="width:${width}px"></div></body>`);
      await page.addScriptTag({ content: source });
      const out = await page.evaluate(
        async ({ tag, hass, device_id }) => {
          const frame = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
          const el = document.createElement(tag);
          el.setConfig({ device_id });
          el.hass = hass;
          document.getElementById("root").append(el);
          // The header is measured once more, when the card gets its width
          for (let i = 0; i < 5; i++) await frame();
          let writes = 0;
          new MutationObserver((list) => {
            writes += list.length;
          }).observe(el.shadowRoot, { subtree: true, childList: true, attributes: true, characterData: true });
          const id = "sensor.office_switch_port_1_receive_rate";
          const poll = async (state) => {
            el.hass = { ...hass, states: { ...hass.states, [id]: { ...hass.states[id], state } } };
            await frame();
            return el.offsetHeight;
          };
          const heights = [el.offsetHeight, await poll("1500.01"), await poll("1500.02")];
          const same = writes;
          for (const v of ["0", "99.9", "999", "123456", "unavailable"]) heights.push(await poll(v));
          return { same, changed: writes > same, heights: [...new Set(heights)] };
        },
        { tag, hass: snmp(PORTS), device_id: SW },
      );
      await page.close();
      assert.equal(out.same, 0, `${tag} ${width}`);
      assert.ok(out.changed);
      assert.equal(out.heights.length, 1, `${tag} ${width}: ${out.heights}`);
    }
});

test("SNMP Device: a switch that stops answering keeps its height and the scroll, whatever comes first", { skip: !browser && "no Chromium" }, async () => {
  for (const tag of ["ha-switch-card", "ha-switch-mini-card"])
    for (const width of [340, 460, 640]) {
      const page = await browser.newPage({ viewport: { width: 800, height: 120 } });
      await page.setContent(`<body style="margin:0"><div id="root" style="width:${width}px"></div></body>`);
      await page.addScriptTag({ content: source });
      const out = await page.evaluate(
        async ({ tag, hass, device_id }) => {
          // The browser's scroll anchoring would hide the jump
          document.scrollingElement.style.overflowAnchor = "none";
          const settled = async () => {
            for (let i = 0; i < 6; i++) await new Promise((done) => requestAnimationFrame(done));
            return `${el.offsetHeight} ${window.scrollY}`;
          };
          const el = document.createElement(tag);
          el.setConfig({ device_id, uplink_port: 1, watched_ports: [4] });
          el.hass = hass;
          document.getElementById("root").append(el);
          await settled();
          window.scrollTo(0, 1e6);
          const seen = [await settled()];
          const states = { ...hass.states };
          const send = async (lost, state) => {
            for (const id of Object.keys(states).filter(lost)) states[id] = { ...states[id], state, attributes: { device_class: states[id].attributes.device_class, unit_of_measurement: states[id].attributes.unit_of_measurement } };
            el.hass = { ...hass, states: { ...states } };
            seen.push(await settled());
          };
          await send((id) => /port_\d$/.test(id), "unavailable");
          await send((id) => id.startsWith("sensor."), "unavailable");
          await send((id) => id.endsWith("_online"), "off");
          const text = el.shadowRoot.textContent;
          el.hass = hass;
          seen.push(await settled());
          return { seen: [...new Set(seen)], text };
        },
        { tag, hass: snmp(PORTS), device_id: SW },
      );
      await page.close();
      assert.equal(out.seen.length, 1, `${tag} ${width}: ${out.seen}`);
      if (tag === "ha-switch-card") assert.match(out.text, /PoE —/);
    }
});

test("SNMP Device: a port unplugged leaves the tiles, a switch never seen up has none", () => {
  const { HaSwitchCard } = loadCard("ha-switch-card.js", NAMES);
  const tiles = (card) => [...html(card).matchAll(/data-key="port-(\d+)"/g)].map((m) => Number(m[1]));
  const card = show(HaSwitchCard, {}, snmp(PORTS));
  assert.deepEqual(tiles(card), [1, 3, 5]);
  card.hass = snmp({ ...PORTS, 3: {} });
  assert.deepEqual(tiles(card), [1, 5]);
  assert.deepEqual(tiles(show(HaSwitchCard, {}, snmp(PORTS, { online: "off" }))), []);
});
