// A UniFi switch (`device_id`): registries and states as homeassistant/components/unifi makes them.
import assert from "node:assert/strict";
import { test } from "node:test";
import { loadCard } from "./load.mjs";

const NAMES = ["HaSwitchCard", "HaSwitchMiniCard", "HaSwitchCardEditor", "COLORS", "findUnifi", "linkSpeed", "linkState", "poePower", "expectedSpeed", "UID_RETRY"];
const MAC = "00:00:00:00:01:01";
const SW = "sw1";
const tick = () => new Promise((r) => setImmediate(r));

// ports: { n: { name?, speed?, poe?, cycle?, object? } }; child: each port a child device (Home Assistant 2026.12+), else
// every entity on the switch's device. `object`: the start of its entity IDs when it was renamed in UniFi.
function unifi(ports, { child = false, state = "connected", device = {} } = {}) {
  const devices = { [SW]: { id: SW, name: "USW Pro", identifiers: [], parent_device_id: null, ...device } };
  const entities = {};
  const states = {};
  const unique = {};
  const add = (entity_id, device_id, translation_key, value, attributes, uid) => {
    entities[entity_id] = { entity_id, device_id, platform: "unifi", ...(translation_key ? { translation_key } : {}) };
    states[entity_id] = { entity_id, state: value, attributes };
    unique[entity_id] = uid;
  };
  if (state) add("sensor.usw_pro_state", SW, "device_state", state, { device_class: "enum" }, `device_state-${MAC}`);
  add("sensor.usw_pro_uptime", SW, null, new Date(Date.now() - 90060000).toISOString(), { device_class: "uptime" }, `device_uptime-${MAC}`);
  add("sensor.usw_pro_temperature", SW, null, "35", { device_class: "temperature", unit_of_measurement: "°C" }, `device_temperature-${MAC}`);
  for (const [n, p] of Object.entries(ports)) {
    const dev = child ? `port${n}` : SW;
    if (child) devices[dev] = { id: dev, name: p.name || `Port ${n}`, identifiers: [["unifi", `port-${MAC}_${n}`]], parent_device_id: SW };
    const base = `usw_pro_${p.object || `port_${n}`}`;
    if (p.speed !== undefined) add(`sensor.${base}_link_speed`, dev, "port_link_speed", String(p.speed), { device_class: "data_rate", unit_of_measurement: "Mbit/s" }, `port_link_speed-${MAC}_${n}`);
    if (p.poe !== undefined) add(`sensor.${base}_poe_power`, dev, "port_poe_power", String(p.poe), { device_class: "power", unit_of_measurement: "W" }, `poe_power-${MAC}_${n}`);
    if (p.cycle) add(`button.${base}_power_cycle`, dev, "port_power_cycle", "unknown", { device_class: "restart" }, `power_cycle-${MAC}_${n}`);
  }
  // Another device of the integration (a client) never counts.
  add("sensor.laptop_link_speed", "client1", "wired_client_link_speed", "1000", {}, "wired_speed-x");
  return { hass: { language: "en", states, entities, devices }, unique };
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

const PORTS = {
  1: { speed: 1000, poe: "0", cycle: true },
  3: { speed: 2500 },
  5: { speed: 100, poe: "5.2", cycle: true },
  7: { speed: 0 },
  8: { speed: 0 },
  16: { speed: 1000, poe: "19.84", cycle: true },
};

for (const child of [false, true]) {
  test(`UniFi switch: ports, colors, PoE, state, uptime and temperature (${child ? "a child device per port" : "all on the switch's device"})`, () => {
    const { HaSwitchCard, COLORS } = loadCard("ha-switch-card.js", NAMES);
    const { hass } = unifi(PORTS, { child });
    let calls = 0;
    hass.callWS = async (m) => {
      if (m.type.startsWith("config/")) calls++;
      return {};
    };
    const card = show(HaSwitchCard, { watched_ports: [7] }, hass);
    assert.equal(calls, 0, "the numbers are known without the unique IDs");
    assert.equal(portOf(card, 1).color, COLORS.green);
    assert.equal(portOf(card, 5).color, COLORS.orange);
    assert.equal(portOf(card, 7).color, COLORS.red, "watched, no link");
    assert.equal(portOf(card, 8).color, COLORS.grey, "empty");
    // No entity of its own: drawn, grey, not a button.
    assert.equal(portOf(card, 2).color, COLORS.grey);
    assert.doesNotMatch(portOf(card, 2).attrs, /data-entity|role/);
    assert.match(portOf(card, 2).info, /Speed unknown/);
    assert.match(portOf(card, 5).attrs, /data-entity="sensor\.usw_pro_port_5_link_speed"/);
    assert.equal(portOf(card, 5).info, " · 100 Mbit/s · expected 1000 Mbit/s · PoE 5.2 W");
    const out = html(card);
    assert.match(out, /class="name">USW Pro</);
    assert.match(out, /title="Online · 4\/16"/);
    assert.match(out, />PoE 25 W</);
    assert.match(out, />35 °C</);
    assert.match(out, />1d 1h 1min</);
    // A tile per port in use, and for the watched one that is down.
    assert.deepEqual([...out.matchAll(/data-key="port-(\d+)"/g)].map((m) => Number(m[1])), [1, 3, 5, 7, 16]);
    assert.doesNotMatch(out, /class="hint"/);
    assert.doesNotMatch(html(show(HaSwitchCard, { show_ports: false }, hass)), /data-key="port-/);
  });
}

test("UniFi switch: a renamed port is placed by its unique ID, asked once and shared by the cards", async () => {
  const { HaSwitchCard, HaSwitchMiniCard } = loadCard("ha-switch-card.js", NAMES);
  // "Desk 12" is not port 12.
  const { hass, unique } = unifi({ 1: { speed: 1000 }, 2: { speed: 100, object: "office_ap" }, 4: { speed: 1000, object: "desk_port_12" } });
  const asked = [];
  hass.callWS = async (m) => {
    if (m.type !== "config/entity_registry/get_entries") return {};
    asked.push([...m.entity_ids]);
    return Object.fromEntries(m.entity_ids.map((id) => [id, { unique_id: unique[id] }]));
  };
  const cards = [show(HaSwitchCard, {}, hass), show(HaSwitchMiniCard, {}, hass)];
  assert.doesNotMatch(html(cards[0]), /class="hint"/, "nothing said while asking");
  await tick();
  for (const card of cards) {
    assert.match(portOf(card, 2).attrs, /office_ap_link_speed/);
    assert.match(portOf(card, 4).attrs, /desk_port_12_link_speed/);
    assert.equal(portOf(card, 12), undefined);
  }
  cards[0].hass = { ...hass, entities: { ...hass.entities } };
  await tick();
  assert.deepEqual(asked, [["sensor.usw_pro_office_ap_link_speed", "sensor.usw_pro_desk_port_12_link_speed"]]);
});

test("UniFi switch: unique IDs refused: the other ports are drawn, a hint says some are missing, asked again later", async (ctx) => {
  ctx.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-25T12:00:00Z") });
  const { HaSwitchCard, UID_RETRY } = loadCard("ha-switch-card.js", NAMES);
  const { hass, unique } = unifi({ 1: { speed: 1000 }, 2: { speed: 100, object: "office_ap" } });
  let calls = 0;
  let refuse = true;
  hass.callWS = async (m) => {
    if (m.type !== "config/entity_registry/get_entries") return {};
    calls++;
    if (refuse) throw { code: "unauthorized" };
    return Object.fromEntries(m.entity_ids.map((id) => [id, { unique_id: unique[id] }]));
  };
  const card = show(HaSwitchCard, {}, hass);
  await tick();
  assert.ok(portOf(card, 1));
  assert.match(html(card), /class="hint"[\s\S]*Some ports are missing/);
  card.hass = { ...hass };
  await tick();
  assert.equal(calls, 1, "not asked at every state change");
  refuse = false;
  ctx.mock.timers.tick(UID_RETRY + 1);
  card.hass = { ...hass };
  await tick();
  assert.equal(calls, 2);
  assert.ok(portOf(card, 2));
  assert.doesNotMatch(html(card), /Some ports are missing/);
});

test("UniFi switch: names given in UniFi (child devices) in the tooltip, escaped; port_names wins", () => {
  const { HaSwitchCard } = loadCard("ha-switch-card.js", NAMES);
  const { hass } = unifi({ 1: { speed: 1000, name: "<b>AP</b>", object: "ap" }, 2: { speed: 1000 } }, { child: true });
  const card = show(HaSwitchCard, {}, hass);
  assert.match(portOf(card, 1).info, /^ · &lt;b&gt;AP&lt;\/b&gt; · 1000 Mbit\/s$/);
  assert.equal(portOf(card, 2).info, " · 1000 Mbit/s");
  assert.match(portOf(show(HaSwitchCard, { port_names: { 1: "Desk" } }, hass), 1).info, /^ · Desk · /);
  // One of its ports picked instead of the switch.
  assert.ok(portOf(show(HaSwitchCard, { device_id: "port1" }, hass), 2));
});

test("link states: expected speeds, 10 Mbit/s is not certain, unknown is not 0", () => {
  const { linkState, linkSpeed, poePower, expectedSpeed } = loadCard("ha-switch-card.js", NAMES);
  const base = { speed: 1000, poe: null, watched: false, own: null, expected: 1000 };
  const link = (o) => linkState({ ...base, ...o });
  assert.equal(link({}), "up");
  assert.equal(link({ speed: 100 }), "slow");
  assert.equal(link({ speed: 100, own: 100, expected: 100 }), "up");
  assert.equal(link({ speed: null, watched: true }), "unknown");
  assert.equal(link({ speed: 0 }), "empty");
  assert.equal(link({ speed: 0, watched: true }), "down");
  // An empty gateway port reports 10 Mbit/s, and the integration does not expose the link itself.
  assert.equal(link({ speed: 10 }), "maybe");
  assert.equal(link({ speed: 10, watched: true }), "slow");
  assert.equal(link({ speed: 10, poe: 3 }), "slow");
  assert.equal(link({ speed: 10, own: 10, expected: 10 }), "up");
  const st = (state, unit) => ({ state, attributes: unit ? { unit_of_measurement: unit } : {} });
  assert.equal(linkSpeed(st("2.5", "Gbit/s")), 2500);
  assert.equal(linkSpeed(st("125", "MB/s")), 1000);
  for (const s of ["unknown", "unavailable"]) assert.equal(linkSpeed(st(s, "Mbit/s")), null);
  assert.equal(linkSpeed(undefined), null);
  assert.equal(poePower(st("5200", "mW")), 5.2);
  assert.equal(expectedSpeed({}, 1), 1000);
  assert.equal(expectedSpeed({ expected_speed: 2500, expected_speeds: { 5: 100 } }, 5), 100);
  assert.equal(expectedSpeed({ expected_speed: 2500, expected_speeds: { 5: 100 } }, 1), 2500);
  assert.equal(expectedSpeed({ expected_speed: 0 }, 1), 0);
});

test("UniFi switch: a possibly empty port is grey, out of the count and of the tiles", () => {
  const { HaSwitchCard, COLORS } = loadCard("ha-switch-card.js", NAMES);
  const { hass } = unifi({ 1: { speed: 10 }, 2: { speed: 1000 } });
  const card = show(HaSwitchCard, {}, hass);
  assert.equal(portOf(card, 1).color, COLORS.grey);
  assert.match(portOf(card, 1).info, /10 Mbit\/s · possibly empty/);
  assert.match(html(card), /title="Online · 1\/2"/);
  assert.doesNotMatch(html(card), /data-key="port-1"/);
});

test("UniFi switch: hints for the sensors disabled by default, a partial PoE total says so", () => {
  const { HaSwitchCard, HaSwitchMiniCard } = loadCard("ha-switch-card.js", NAMES);
  // Only the power cycle buttons are enabled by default: they tell the PoE ports.
  const bare = unifi({ 1: { cycle: true }, 2: { cycle: true } }).hass;
  const card = show(HaSwitchCard, {}, bare);
  assert.match(html(card), /No link speed sensor found/);
  assert.match(html(card), /No PoE power sensor found/);
  assert.match(html(card), /class="hint" data-url="\/config\/devices\/device\/sw1" role="link"/);
  assert.doesNotMatch(html(card), />PoE /);
  assert.doesNotMatch(html(show(HaSwitchCard, {}, { ...bare, user: { is_admin: false } })), /config\/devices/);
  assert.doesNotMatch(html(show(HaSwitchCard, { show_hints: false }, bare)), /class="hint"/);
  const mini = html(show(HaSwitchMiniCard, {}, bare));
  assert.match(mini, /No link speed sensor found/);
  assert.doesNotMatch(mini, /No PoE power sensor found/);
  // No PoE port: no PoE hint.
  assert.doesNotMatch(html(show(HaSwitchCard, {}, unifi({ 1: { speed: 1000 } }).hass)), /class="hint"/);
  // Port 2 has PoE but no sensor.
  const partial = unifi({ 1: { speed: 1000, poe: "4", cycle: true }, 2: { speed: 1000, cycle: true } }).hass;
  assert.match(html(show(HaSwitchCard, {}, partial)), />PoE ≥ 4 W</);
  // Another device, without ports.
  const none = html(show(HaSwitchCard, { device_id: "client1" }, partial));
  assert.match(none, /No port found/);
  assert.doesNotMatch(none, /class="port"/);
});

test("UniFi switch: device states; the ports of a disconnected switch are drawn off", () => {
  const { HaSwitchCard, COLORS } = loadCard("ha-switch-card.js", NAMES);
  const at = (state, config = {}) => show(HaSwitchCard, config, unifi({ 1: { speed: 1000, poe: "4" } }, { state }).hass);
  for (const [state, color, port] of [
    ["connected", COLORS.green, COLORS.green],
    ["upgrading", COLORS.orange, COLORS.green],
    ["heartbeat_missed", COLORS.orange, COLORS.green],
    ["disconnected", COLORS.red, COLORS.grey],
    ["unavailable", COLORS.grey, COLORS.grey],
    // A state code the integration does not name.
    ["unknown", COLORS.grey, COLORS.green],
  ]) {
    const card = at(state);
    assert.equal(card._statusColor(), color, state);
    assert.equal(portOf(card, 1).color, port, state);
  }
  assert.doesNotMatch(html(at("disconnected")), />PoE |data-key="port-/);
  // The state sensor disabled: no status, the ports stay.
  assert.equal(portOf(at(null), 1).color, COLORS.green);
});

test("UniFi switch: a new speed, or a registry change, redraws the card", () => {
  const { HaSwitchCard, COLORS } = loadCard("ha-switch-card.js", NAMES);
  const { hass } = unifi({ 1: { speed: 1000 } });
  const card = show(HaSwitchCard, {}, hass);
  const id = "sensor.usw_pro_port_1_link_speed";
  card.hass = { ...hass, states: { ...hass.states, [id]: { ...hass.states[id], state: "100" } } };
  assert.ok(card._key.includes("100"));
  card._key = "";
  card.shadowRoot.firstChild = null;
  card._render();
  assert.equal(portOf(card, 1).color, COLORS.orange);
  card.hass = unifi({ 1: { speed: 1000 }, 2: { speed: 1000 } }).hass;
  assert.ok(portOf(card, 2));
});

test("UniFi mini card: colored ports, count and total PoE", () => {
  const { HaSwitchMiniCard, COLORS } = loadCard("ha-switch-card.js", NAMES);
  const card = show(HaSwitchMiniCard, {}, unifi(PORTS).hass);
  assert.equal(portOf(card, 5).color, COLORS.orange);
  assert.match(html(card), /title="Online · 4\/16"/);
  assert.match(html(card), /class="rt"[^>]*title="PoE"[\s\S]*>25 W</);
  assert.doesNotMatch(html(card), /data-key="port-/);
});

test("without device_id nothing changes: the pattern's ports, no UniFi lookup", () => {
  const { HaSwitchCard, COLORS } = loadCard("ha-switch-card.js", NAMES);
  const { hass } = unifi(PORTS);
  hass.states["sensor.p1"] = { state: "1", attributes: {} };
  const card = new HaSwitchCard();
  card.setConfig({ ports: 2, port_pattern: "sensor.p{n}", expected_speed: 1000 });
  card.hass = hass;
  assert.match(html(card), /<g class="port" data-entity="sensor\.p1" role="button" tabindex="0">\s*<title>Port 1<\/title>/);
  assert.equal(portOf(card, 1).color, COLORS.green);
  assert.doesNotMatch(html(card), /class="hint"|PoE|usw_pro/);
  // The device removed in the editor: back to the pattern's ports, watched again.
  const back = show(HaSwitchCard, {}, hass);
  back.setConfig({ ports: 2, port_pattern: "sensor.p{n}" });
  assert.deepEqual([...back._watchedIds], ["sensor.p1", "sensor.p2"]);
});

test("editor: the UniFi switch and its options, in both editors; the switch's ports to watch", () => {
  const { HaSwitchCardEditor } = loadCard("ha-switch-card.js", NAMES);
  const fields = (config) => {
    const editor = new HaSwitchCardEditor();
    editor.setConfig({ type: "custom:ha-switch-card", ...config });
    editor.hass = unifi(PORTS).hass;
    return { editor, first: editor._form.schema[0], schema: editor._form.schema.find((s) => s.name === "ports_section").schema };
  };
  const names = (s) => s.map((f) => f.name);
  const { first, schema: plain } = fields({});
  assert.equal(first.name, "device_id");
  assert.equal(JSON.stringify(first.selector), JSON.stringify({ device: { filter: [{ integration: "unifi", manufacturer: "Ubiquiti Networks" }, { integration: "snmp_device" }] } }));
  assert.ok(names(plain).includes("port_pattern"));
  assert.ok(!names(plain).includes("expected_speed"));
  const { editor, schema } = fields({ device_id: SW });
  for (const f of ["expected_speed", "show_ports", "show_hints"]) assert.ok(names(schema).includes(f), f);
  assert.ok(!names(schema).includes("port_pattern"));
  assert.equal(schema.find((s) => s.name === "watched_ports").selector.select.options.length, 16);
  assert.match(editor._form.computeHelper({ name: "ports" }), /16/);
});

test("a port renamed in UniFi is renamed on the card at once", () => {
  const { HaSwitchCard } = loadCard("ha-switch-card.js", NAMES);
  const { hass } = unifi({ 1: { name: "Desk", speed: 1000 } }, { child: true });
  const card = show(HaSwitchCard, {}, hass);
  assert.match(portOf(card, 1).info, /Desk/);
  card.hass = { ...hass, devices: { ...hass.devices, port1: { ...hass.devices.port1, name: "Office" } } };
  assert.match(portOf(card, 1).info, /Office/);
});
