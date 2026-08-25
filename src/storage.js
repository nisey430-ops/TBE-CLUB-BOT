import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = path.resolve('data');
const DATA_FILE = path.join(DATA_DIR, 'store.json');

const DEFAULT_DATA = {
  guilds: {},
  events: {},
  tickets: {},
  counters: { event: 0, ticket: 0 }
};

function ensureStore() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DATA_FILE)) {
    fs.writeFileSync(DATA_FILE, JSON.stringify(DEFAULT_DATA, null, 2));
  }
}

export function loadStore() {
  ensureStore();
  try {
    const parsed = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    return {
      ...DEFAULT_DATA,
      ...parsed,
      guilds: parsed.guilds || {},
      events: parsed.events || {},
      tickets: parsed.tickets || {},
      counters: { ...DEFAULT_DATA.counters, ...(parsed.counters || {}) }
    };
  } catch {
    return structuredClone(DEFAULT_DATA);
  }
}

export function saveStore(store) {
  ensureStore();
  const temp = `${DATA_FILE}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(store, null, 2));
  fs.renameSync(temp, DATA_FILE);
}

export function getGuildConfig(guildId) {
  const store = loadStore();
  return store.guilds[guildId] || null;
}

export function upsertGuildConfig(guildId, patch) {
  const store = loadStore();
  const current = store.guilds[guildId] || {
    guildId,
    clubName: null,
    themeColor: '#00D9D9',
    timezone: 'America/New_York',
    status: 'CLOSED'
  };
  store.guilds[guildId] = { ...current, ...patch, guildId };
  saveStore(store);
  return store.guilds[guildId];
}

export function nextId(type) {
  const store = loadStore();
  store.counters[type] = (store.counters[type] || 0) + 1;
  saveStore(store);
  return store.counters[type];
}

export function saveEvent(event) {
  const store = loadStore();
  store.events[String(event.id)] = event;
  saveStore(store);
  return event;
}

export function getEvent(id) {
  return loadStore().events[String(id)] || null;
}

export function updateEvent(id, patch) {
  const store = loadStore();
  const key = String(id);
  if (!store.events[key]) return null;
  store.events[key] = { ...store.events[key], ...patch };
  saveStore(store);
  return store.events[key];
}

export function listGuildEvents(guildId, { upcomingOnly = false } = {}) {
  const now = Date.now();
  return Object.values(loadStore().events)
    .filter(e => e.guildId === guildId)
    .filter(e => !upcomingOnly || !e.startAt || e.startAt > now)
    .sort((a, b) => (a.startAt || Number.MAX_SAFE_INTEGER) - (b.startAt || Number.MAX_SAFE_INTEGER));
}

export function listAllEvents() {
  return Object.values(loadStore().events);
}

export function listGuildConfigs() {
  return Object.values(loadStore().guilds);
}

export function saveTicket(ticket) {
  const store = loadStore();
  store.tickets[String(ticket.id)] = ticket;
  saveStore(store);
  return ticket;
}

export function updateTicket(id, patch) {
  const store = loadStore();
  const key = String(id);
  if (!store.tickets[key]) return null;
  store.tickets[key] = { ...store.tickets[key], ...patch };
  saveStore(store);
  return store.tickets[key];
}
