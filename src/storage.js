import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = path.resolve('data');
const DATA_FILE = path.join(DATA_DIR, 'store.json');

const DEFAULT_DATA = {
  guilds: {},
  events: {},
  tickets: {},
  staffProfiles: {},
  shifts: {},
  applicationTypes: {},
  applications: {},
  levels: {},
  inviteStats: {},
  inviteJoins: {},
  rolePanels: {},
  dailyMessages: {},
  counters: {
    event: 0,
    ticket: 0,
    shift: 0,
    applicationType: 0,
    application: 0,
    rolePanel: 0,
    dailyMessage: 0
  }
};

function ensureStore() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DATA_FILE)) {
    fs.writeFileSync(DATA_FILE, JSON.stringify(DEFAULT_DATA, null, 2));
  }
}

function normalized(parsed = {}) {
  const out = { ...DEFAULT_DATA, ...parsed };
  for (const key of [
    'guilds', 'events', 'tickets', 'staffProfiles', 'shifts',
    'applicationTypes', 'applications', 'levels', 'inviteStats',
    'inviteJoins', 'rolePanels', 'dailyMessages'
  ]) out[key] = parsed[key] || {};
  out.counters = { ...DEFAULT_DATA.counters, ...(parsed.counters || {}) };
  return out;
}

export function loadStore() {
  ensureStore();
  try {
    return normalized(JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')));
  } catch (error) {
    console.error('Unable to read data/store.json. Using an empty store.', error);
    return structuredClone(DEFAULT_DATA);
  }
}

export function saveStore(store) {
  ensureStore();
  const temp = `${DATA_FILE}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(store, null, 2));
  fs.renameSync(temp, DATA_FILE);
}

export function mutateStore(mutator) {
  const store = loadStore();
  const result = mutator(store);
  saveStore(store);
  return result;
}

export function nextId(type) {
  return mutateStore(store => {
    store.counters[type] = (store.counters[type] || 0) + 1;
    return store.counters[type];
  });
}

// Guild settings
export function getGuildConfig(guildId) {
  return loadStore().guilds[guildId] || null;
}

export function upsertGuildConfig(guildId, patch) {
  return mutateStore(store => {
    const current = store.guilds[guildId] || {
      guildId,
      clubName: null,
      themeColor: '#00D9D9',
      timezone: 'America/New_York',
      status: 'CLOSED',
      welcome: { enabled: false },
      leave: { enabled: false },
      levels: { enabled: false, rewards: {} },
      logs: {},
      staff: { autoClockOutHours: 12 }
    };
    store.guilds[guildId] = {
      ...current,
      ...patch,
      welcome: { ...(current.welcome || {}), ...(patch.welcome || {}) },
      leave: { ...(current.leave || {}), ...(patch.leave || {}) },
      levels: {
        ...(current.levels || {}),
        ...(patch.levels || {}),
        rewards: patch.levels && Object.prototype.hasOwnProperty.call(patch.levels, 'rewards')
          ? (patch.levels.rewards || {})
          : ((current.levels || {}).rewards || {})
      },
      logs: { ...(current.logs || {}), ...(patch.logs || {}) },
      staff: { ...(current.staff || {}), ...(patch.staff || {}) },
      guildId
    };
    return store.guilds[guildId];
  });
}

export function listGuildConfigs() {
  return Object.values(loadStore().guilds);
}

// Events
export function saveEvent(event) {
  return mutateStore(store => (store.events[String(event.id)] = event));
}
export function getEvent(id) { return loadStore().events[String(id)] || null; }
export function updateEvent(id, patch) {
  return mutateStore(store => {
    const key = String(id);
    if (!store.events[key]) return null;
    store.events[key] = { ...store.events[key], ...patch };
    return store.events[key];
  });
}
export function listGuildEvents(guildId, { upcomingOnly = false } = {}) {
  const now = Date.now();
  return Object.values(loadStore().events)
    .filter(e => e.guildId === guildId)
    .filter(e => !upcomingOnly || !e.startAt || e.startAt > now)
    .sort((a, b) => (a.startAt || Number.MAX_SAFE_INTEGER) - (b.startAt || Number.MAX_SAFE_INTEGER));
}
export function listAllEvents() { return Object.values(loadStore().events); }

// Tickets
export function saveTicket(ticket) {
  return mutateStore(store => (store.tickets[String(ticket.id)] = ticket));
}
export function updateTicket(id, patch) {
  return mutateStore(store => {
    const key = String(id);
    if (!store.tickets[key]) return null;
    store.tickets[key] = { ...store.tickets[key], ...patch };
    return store.tickets[key];
  });
}

// Staff profiles and shifts
const memberKey = (guildId, userId) => `${guildId}:${userId}`;
export function getStaffProfile(guildId, userId) {
  return loadStore().staffProfiles[memberKey(guildId, userId)] || null;
}
export function upsertStaffProfile(guildId, userId, patch) {
  return mutateStore(store => {
    const key = memberKey(guildId, userId);
    const current = store.staffProfiles[key] || { guildId, userId, createdAt: Date.now() };
    store.staffProfiles[key] = { ...current, ...patch, guildId, userId };
    return store.staffProfiles[key];
  });
}
export function listStaffProfiles(guildId) {
  return Object.values(loadStore().staffProfiles).filter(p => p.guildId === guildId);
}
export function saveShift(shift) {
  return mutateStore(store => (store.shifts[String(shift.id)] = shift));
}
export function getShift(id) { return loadStore().shifts[String(id)] || null; }
export function updateShift(id, patch) {
  return mutateStore(store => {
    const key = String(id);
    if (!store.shifts[key]) return null;
    store.shifts[key] = { ...store.shifts[key], ...patch };
    return store.shifts[key];
  });
}
export function getActiveShift(guildId, userId) {
  return Object.values(loadStore().shifts)
    .filter(s => s.guildId === guildId && s.userId === userId && ['CLOCKED_IN', 'BREAK'].includes(s.status))
    .sort((a, b) => b.startedAt - a.startedAt)[0] || null;
}
export function listGuildShifts(guildId, userId = null) {
  return Object.values(loadStore().shifts)
    .filter(s => s.guildId === guildId && (!userId || s.userId === userId))
    .sort((a, b) => b.startedAt - a.startedAt);
}
export function listAllShifts() { return Object.values(loadStore().shifts); }

// Application builders and submissions
export function saveApplicationType(type) {
  return mutateStore(store => (store.applicationTypes[String(type.id)] = type));
}
export function getApplicationType(id) { return loadStore().applicationTypes[String(id)] || null; }
export function updateApplicationType(id, patch) {
  return mutateStore(store => {
    const key = String(id);
    if (!store.applicationTypes[key]) return null;
    store.applicationTypes[key] = { ...store.applicationTypes[key], ...patch };
    return store.applicationTypes[key];
  });
}
export function deleteApplicationType(id) {
  return mutateStore(store => delete store.applicationTypes[String(id)]);
}
export function listApplicationTypes(guildId) {
  return Object.values(loadStore().applicationTypes)
    .filter(a => a.guildId === guildId)
    .sort((a, b) => a.id - b.id);
}
export function saveApplication(application) {
  return mutateStore(store => (store.applications[String(application.id)] = application));
}
export function getApplication(id) { return loadStore().applications[String(id)] || null; }
export function updateApplication(id, patch) {
  return mutateStore(store => {
    const key = String(id);
    if (!store.applications[key]) return null;
    store.applications[key] = { ...store.applications[key], ...patch };
    return store.applications[key];
  });
}
export function listApplications(guildId, userId = null) {
  return Object.values(loadStore().applications)
    .filter(a => a.guildId === guildId && (!userId || a.userId === userId))
    .sort((a, b) => b.createdAt - a.createdAt);
}

// Levels
export function getLevelData(guildId, userId) {
  return loadStore().levels[memberKey(guildId, userId)] || { guildId, userId, xp: 0, messages: 0, voiceMinutes: 0 };
}
export function upsertLevelData(guildId, userId, patch) {
  return mutateStore(store => {
    const key = memberKey(guildId, userId);
    const current = store.levels[key] || { guildId, userId, xp: 0, messages: 0, voiceMinutes: 0 };
    store.levels[key] = { ...current, ...patch, guildId, userId };
    return store.levels[key];
  });
}
export function listGuildLevels(guildId) {
  return Object.values(loadStore().levels)
    .filter(l => l.guildId === guildId)
    .sort((a, b) => (b.xp || 0) - (a.xp || 0));
}

// Invite stats
export function getInviteStats(guildId, userId) {
  return loadStore().inviteStats[memberKey(guildId, userId)] || {
    guildId, userId, real: 0, left: 0, bonus: 0
  };
}
export function upsertInviteStats(guildId, userId, patch) {
  return mutateStore(store => {
    const key = memberKey(guildId, userId);
    const current = store.inviteStats[key] || { guildId, userId, real: 0, left: 0, bonus: 0 };
    store.inviteStats[key] = { ...current, ...patch, guildId, userId };
    return store.inviteStats[key];
  });
}
export function setInviteJoin(guildId, userId, data) {
  return mutateStore(store => (store.inviteJoins[memberKey(guildId, userId)] = { guildId, userId, ...data }));
}
export function getInviteJoin(guildId, userId) {
  return loadStore().inviteJoins[memberKey(guildId, userId)] || null;
}
export function listGuildInviteStats(guildId) {
  return Object.values(loadStore().inviteStats)
    .filter(i => i.guildId === guildId)
    .sort((a, b) => ((b.real || 0) - (b.left || 0) + (b.bonus || 0)) - ((a.real || 0) - (a.left || 0) + (a.bonus || 0)));
}

// Role panels
export function saveRolePanel(panel) {
  return mutateStore(store => (store.rolePanels[String(panel.id)] = panel));
}
export function getRolePanel(id) { return loadStore().rolePanels[String(id)] || null; }
export function updateRolePanel(id, patch) {
  return mutateStore(store => {
    const key = String(id);
    if (!store.rolePanels[key]) return null;
    store.rolePanels[key] = { ...store.rolePanels[key], ...patch };
    return store.rolePanels[key];
  });
}
export function deleteRolePanel(id) {
  return mutateStore(store => delete store.rolePanels[String(id)]);
}
export function listRolePanels(guildId) {
  return Object.values(loadStore().rolePanels).filter(p => p.guildId === guildId).sort((a, b) => a.id - b.id);
}

// Daily scheduled messages
export function saveDailyMessage(item) {
  return mutateStore(store => (store.dailyMessages[String(item.id)] = item));
}
export function getDailyMessage(id) { return loadStore().dailyMessages[String(id)] || null; }
export function updateDailyMessage(id, patch) {
  return mutateStore(store => {
    const key = String(id);
    if (!store.dailyMessages[key]) return null;
    store.dailyMessages[key] = { ...store.dailyMessages[key], ...patch };
    return store.dailyMessages[key];
  });
}
export function deleteDailyMessage(id) {
  return mutateStore(store => delete store.dailyMessages[String(id)]);
}
export function listDailyMessages(guildId = null) {
  return Object.values(loadStore().dailyMessages)
    .filter(d => !guildId || d.guildId === guildId)
    .sort((a, b) => a.id - b.id);
}
