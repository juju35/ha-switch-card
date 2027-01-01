/* ------------------------------------------------------------------ */
/* SNMP Device (juju35/ha-snmp-device): the ports of a switch           */
/* ------------------------------------------------------------------ */
// One device per switch. Each port has a link binary sensor (attributes: the interface's name, the alias set on the
// switch, the speed), total and rate sensors, told apart by their translation keys; the port's number is in their
// name ("Port 3"), the same in every language. The sensors of the maker's profile (temperature, PoE…) have no key.
import { findUnifi, MBIT } from "./unifi.js";

const SNMP_PLATFORM = 'snmp_device';
const SNMP_PORT_KEYS = { link: 'link', received: 'rx', sent: 'tx', received_rate: 'rxRate', sent_rate: 'txRate' };
const SNMP_OWN_KEYS = { online: 'online', last_restart: 'uptime', cpu: 'cpu', memory: 'memory' };
const SNMP_OWN_NAMES = [['cpu', /^cpu usage$/i, /_cpu_usage$/], ['memory', /^memory usage$/i, /_memory_usage$/], ['poe', /^poe power$/i, /_poe_power$/], ['temperature', /^temperature$/i, /_temperature$/]];

const snmpNumber = (e, entityId) => {
  const n = parseInt((/^port (\d+)\b/i.exec(e.name || '') || /_port_(\d+)(?=_|$)/.exec(entityId))?.[1], 10);
  return n > 0 && n <= 128 ? n : null;
};
// "GigabitEthernet3" → ["GigabitEthernet", 3]
const snmpInterface = (name) => {
  const m = /^(.*?)(\d+)$/.exec(name || '');
  return m ? [m[1], parseInt(m[2], 10)] : null;
};

/**
 * What Home Assistant knows of an SNMP Device switch, in the shape of findUnifi: `ports` (number → { link, rx, tx,
 * rxRate, txRate } entity IDs), `names`, and the switch's own `online`, `uptime`, `cpu`, `memory`, `poe` and
 * `temperature`. A renamed port gets its number back from its interface ("GigabitEthernet3") when the others show that
 * it is the port's; `waiting` lists those whose interface is not known yet. A device whose interfaces are not numbered
 * ports at all (eth0, wan…) has them in their order, by name.
 */
export const findSnmp = (hass, id) => {
  const out = { id, dev: hass?.devices?.[id], snmp: true, ports: new Map(), names: new Map(), own: [], state: null, unplaced: [], waiting: [] };
  const lost = [];
  const loose = [];
  const mine = Object.entries(hass?.entities || {}).filter(([, e]) => e.device_id === id && e.platform === SNMP_PLATFORM);
  for (const [entityId, e] of mine) {
    const kind = SNMP_PORT_KEYS[e.translation_key];
    if (!kind) {
      const own = SNMP_OWN_KEYS[e.translation_key] || (!e.translation_key && SNMP_OWN_NAMES.find(([, name, object]) => (e.name ? name.test(e.name) : object.test(entityId)))?.[0]);
      if (own) out[own] ??= entityId;
      else if (!e.translation_key) out.own.push(entityId);
      continue;
    }
    const n = snmpNumber(e, entityId);
    if (!n) {
      (kind === 'link' ? lost : loose).push([entityId, e, kind]);
      continue;
    }
    if (!out.ports.has(n)) out.ports.set(n, {});
    out.ports.get(n)[kind] ??= entityId;
    if (kind === 'link' && e.name && !/^port \d+$/i.test(e.name)) out.names.set(n, e.name);
  }
  if (!lost.length) return out;
  const interfaceOf = (entityId) => hass.states?.[entityId]?.attributes?.interface;
  const numbered = new Set();
  for (const [n, p] of out.ports) {
    if (p.link && interfaceOf(p.link) === undefined) out.waiting.push(p.link);
    const own = snmpInterface(interfaceOf(p.link));
    if (own?.[1] === n) numbered.add(own[0]);
  }
  const alone = !out.ports.size;
  lost.sort(([a, x], [b, y]) => String(x.name || a).localeCompare(String(y.name || b), 'en', { numeric: true }));
  for (const [entityId, e] of lost) {
    let n = alone ? out.ports.size + 1 : null;
    if (!alone) {
      const own = snmpInterface(interfaceOf(entityId));
      if (own && numbered.has(own[0]) && !out.ports.get(own[1])?.link) n = own[1];
      // Without its state yet; an interface that has no number (a VLAN) is known, and no port: nothing to wait for.
      else if (interfaceOf(entityId) === undefined) out.waiting.push(entityId);
    }
    if (!n) continue;
    const port = { ...out.ports.get(n), link: entityId };
    // "eth0 received" goes with "eth0".
    for (const [id, other, kind] of loose) if (e.name && other.name?.startsWith(`${e.name} `)) port[kind] ??= id;
    out.ports.set(n, port);
    if (e.name) out.names.set(n, e.name);
  }
  return out;
};

// The switch of `device_id`, whichever of the two integrations has it.
export const findSwitch = (hass, id) => {
  const unifi = findUnifi(hass, id);
  if (unifi.ports.size || unifi.state || unifi.unplaced.length) return unifi;
  const snmp = Object.values(hass?.entities || {}).some((e) => e.device_id === id && e.platform === SNMP_PLATFORM);
  return snmp ? findSnmp(hass, id) : unifi;
};

// A rate sensor in bytes/s, whatever unit the user picked for it; null without a value.
export const snmpRate = (st) => {
  const v = parseFloat(st?.state);
  const f = MBIT[st?.attributes?.unit_of_measurement];
  return Number.isFinite(v) && f ? v * f * 125000 : null;
};
