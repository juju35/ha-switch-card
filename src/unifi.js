/* ------------------------------------------------------------------ */
/* UniFi Network: the ports of a switch, found from its device         */
/* ------------------------------------------------------------------ */
// The integration (homeassistant/components/unifi) gives each port a link speed and, with PoE, a PoE power sensor (both
// disabled by default) and a power cycle button (enabled by default, PoE ports only). Up to Home Assistant 2026.11 they
// belong to the switch's device; since 2026.12 each port is a child device (`parent_device_id`) of the switch, whose
// identifier `port-<mac>_<n>` holds the port number. The unique IDs hold it too: `port_link_speed-<mac>_<n>`.
const UNIFI_KINDS = {
  speed: { key: 'port_link_speed', suffix: '_link_speed', domain: 'sensor.' },
  poe: { key: 'port_poe_power', suffix: '_poe_power', domain: 'sensor.' },
  cycle: { key: 'port_power_cycle', suffix: '_power_cycle', domain: 'button.' },
};
// Entity IDs end like this in English only; releases before the translation keys always named them in English.
const unifiKind = (e) =>
  Object.keys(UNIFI_KINDS).find((k) => {
    const { key, suffix, domain } = UNIFI_KINDS[k];
    return e.entity_id.startsWith(domain) && (e.translation_key ? e.translation_key === key : e.entity_id.endsWith(suffix));
  });

// "Living room" → "living_room", as in the entity IDs.
const slug = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');

const portNumber = (id) => {
  const n = parseInt(/_(\d+)$/.exec(String(id ?? ''))?.[1], 10);
  return n > 0 && n <= 128 ? n : null;
};
// The port number of a port's child device, from its identifier.
const childPort = (dev) => {
  const own = (dev?.identifiers || []).find(([domain, id]) => domain === 'unifi' && String(id).startsWith('port-'));
  return own ? portNumber(own[1]) : null;
};

// Unique IDs by entity ID (null: not in the registry), shared by the cards of the page. `hass.entities` does not have
// them; `config/entity_registry/get_entries` does, for any user (no admin right needed).
const uniqueIds = new Map();
const uniqueIdCalls = new Map();
export const UID_RETRY = 5 * 60000;
export const fetchUniqueIds = (hass, ids) => {
  const key = ids.join();
  if (!uniqueIdCalls.has(key)) {
    const call = Promise.resolve(hass.callWS({ type: 'config/entity_registry/get_entries', entity_ids: ids }))
      .then((r) => {
        for (const id of ids) uniqueIds.set(id, r?.[id]?.unique_id ?? null);
      })
      .finally(() => uniqueIdCalls.delete(key));
    uniqueIdCalls.set(key, call);
  }
  return uniqueIdCalls.get(key);
};

/**
 * What Home Assistant knows of a UniFi switch: `ports` (number → { speed, poe, cycle } entity IDs), their `names` given
 * in UniFi (child devices only), its own `state`, `own` entities (uptime and temperature are told apart by their state's device class), and `unplaced`, the entities
 * whose port number is not known yet. A number is read from the child device, else from an entity ID that is exactly
 * `<device>_port_<n>_<suffix>` (a port renamed "Desk 12" must not pass for port 12), else from the unique ID.
 */
export const findUnifi = (hass, deviceId) => {
  const devices = hass?.devices || {};
  // One of the switch's ports picked instead of the switch.
  const id = devices[deviceId]?.parent_device_id || deviceId;
  const dev = devices[id];
  const names = [dev?.name_by_user, dev?.name].filter(Boolean).map((n) => `${slug(n)}_port_`);
  const out = { id, dev, ports: new Map(), names: new Map(), own: [], state: null, unplaced: [] };
  const add = (n, kind, entity) => {
    if (!out.ports.has(n)) out.ports.set(n, {});
    if (kind) out.ports.get(n)[kind] ??= entity;
  };
  for (const d of Object.values(devices)) {
    const n = d?.parent_device_id === id ? childPort(d) : null;
    if (!n) continue;
    add(n);
    const name = String(d.name_by_user || d.name || '').trim();
    // "Port 5", UniFi's name of a port left unnamed, says nothing more than its number.
    if (name && !/^port \d+$/i.test(name)) out.names.set(n, name);
  }
  for (const [entity_id, entry] of Object.entries(hass?.entities || {})) {
    if (entry.platform !== 'unifi' || !entry.device_id) continue;
    const child = entry.device_id === id ? null : devices[entry.device_id];
    if (child ? child.parent_device_id !== id : entry.device_id !== id) continue;
    const e = { ...entry, entity_id };
    const kind = unifiKind(e);
    if (!kind) {
      if (child) continue;
      if (e.translation_key === 'device_state') out.state = entity_id;
      else if (!e.translation_key && entity_id.startsWith('sensor.')) out.own.push(entity_id);
      continue;
    }
    let n = childPort(child);
    if (!n) {
      const object = entity_id.slice(UNIFI_KINDS[kind].domain.length);
      const prefix = names.find((p) => object.startsWith(p));
      n = prefix ? parseInt(/^(\d+)_(?:link_speed|poe_power|power_cycle)$/.exec(object.slice(prefix.length))?.[1], 10) || null : null;
    }
    if (!n) n = portNumber(uniqueIds.get(entity_id));
    if (n) add(n, kind, entity_id);
    else out.unplaced.push(entity_id);
  }
  return out;
};
export const hasUniqueId = (id) => uniqueIds.has(id);

// The device's own entity of a device class (uptime was a plain timestamp before Home Assistant 2026.8).
export const ownEntity = (hass, own, classes) => own.find((id) => classes.includes(hass.states?.[id]?.attributes?.device_class)) ?? null;

// The device state sensor (its fixed states): connected, unreachable, or in between (updating, adopting…).
export const UNIFI_DOWN = ['disconnected', 'inform_error', 'adoption_failed', 'isolated'];

// A sensor's number in Mbit/s or W whatever unit the user picked for it; null when there is none (unavailable,
// unknown, missing): never 0.
export const MBIT = { 'bit/s': 1e-6, 'kbit/s': 1e-3, 'Mbit/s': 1, 'Gbit/s': 1e3, 'B/s': 8e-6, 'kB/s': 8e-3, 'MB/s': 8, 'GB/s': 8e3, 'KiB/s': 0.008192, 'MiB/s': 8.388608, 'GiB/s': 8589.934592 };
const WATT = { mW: 1e-3, W: 1, kW: 1e3 };
const inUnit = (st, units, def) => {
  const v = parseFloat(st?.state);
  const f = units[st?.attributes?.unit_of_measurement ?? def];
  return Number.isFinite(v) && f ? Number((v * f).toFixed(3)) : null;
};
export const linkSpeed = (st) => inUnit(st, MBIT, 'Mbit/s');
export const poePower = (st) => inUnit(st, WATT, 'W');

// The speed expected on a port: its own (`expected_speeds: { 5: 100 }`), else `expected_speed`, else 1000 Mbit/s.
export const ownExpected = (c, n) => {
  const m = c.expected_speeds;
  const v = m && typeof m === 'object' && !Array.isArray(m) ? m[n] : null;
  return v != null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null;
};
export const expectedSpeed = (c, n) => ownExpected(c, n) ?? (c.expected_speed != null && c.expected_speed !== '' && Number.isFinite(Number(c.expected_speed)) ? Number(c.expected_speed) : 1000);

/**
 * The link of a port: 'up', 'slow' (under its expected speed), 'down' (0 Mbit/s on a watched port), 'empty' (0 on
 * another), 'maybe' or 'unknown' (no value). The integration does not expose whether a port has a link, and an empty
 * gateway port reports 10 Mbit/s: that speed alone is 'maybe', unless something tells the port is in use (it is
 * watched, has a speed of its own in `expected_speeds`, or powers a device).
 */
export const linkState = ({ speed, poe, watched, own, expected }) => {
  if (speed == null) return 'unknown';
  if (speed <= 0) return watched ? 'down' : 'empty';
  if (speed <= 10 && !watched && own == null && !(poe > 0)) return 'maybe';
  return speed < expected ? 'slow' : 'up';
};
