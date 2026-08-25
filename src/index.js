import 'dotenv/config';
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  Client,
  EmbedBuilder,
  GatewayIntentBits,
  ModalBuilder,
  Partials,
  PermissionFlagsBits,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
  TextInputBuilder,
  TextInputStyle
} from 'discord.js';
import { DateTime } from 'luxon';

import { commandJSON } from './commands.js';
import {
  deleteApplicationType,
  deleteDailyMessage,
  deleteRolePanel,
  getActiveShift,
  getApplication,
  getApplicationType,
  getDailyMessage,
  getEvent,
  getGuildConfig,
  getInviteJoin,
  getInviteStats,
  getLevelData,
  getRolePanel,
  getShift,
  getStaffProfile,
  listAllEvents,
  listAllShifts,
  listApplications,
  listApplicationTypes,
  listDailyMessages,
  listGuildConfigs,
  listGuildEvents,
  listGuildInviteStats,
  listGuildLevels,
  listGuildShifts,
  listRolePanels,
  listStaffProfiles,
  nextId,
  saveApplication,
  saveApplicationType,
  saveDailyMessage,
  saveEvent,
  saveRolePanel,
  saveShift,
  saveTicket,
  setInviteJoin,
  updateApplication,
  updateApplicationType,
  updateDailyMessage,
  updateEvent,
  updateRolePanel,
  updateShift,
  updateTicket,
  upsertGuildConfig,
  upsertInviteStats,
  upsertLevelData,
  upsertStaffProfile
} from './storage.js';
import { parseFlyerText, parseWhenToMillis, readFlyer } from './flyer.js';
import {
  applicationPanelRows,
  applicationReviewRows,
  clockPanelRows,
  clubEmbed,
  colorInt,
  dashboardRows,
  eventPublicRows,
  eventReviewRows,
  ticketPanelRow
} from './ui.js';

const token = process.env.DISCORD_TOKEN;
if (!token) {
  console.error('Missing DISCORD_TOKEN in environment variables.');
  process.exit(1);
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.DirectMessages,
    GatewayIntentBits.GuildInvites,
    GatewayIntentBits.GuildVoiceStates
  ],
  partials: [Partials.Channel, Partials.Message, Partials.User, Partials.GuildMember]
});

const xpCooldowns = new Map();
const inviteCache = new Map();
const activeApplicationSessions = new Set();

function configured(guildId) {
  return getGuildConfig(guildId);
}

function mentionRole(id) {
  return id ? `<@&${id}>` : '';
}

function truncate(text, max = 1000) {
  const value = String(text ?? '');
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

function validUrl(value) {
  if (!value) return false;
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol);
  } catch {
    return false;
  }
}

function safeName(value, fallback = 'channel') {
  return String(value || fallback)
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 70) || fallback;
}

function parseHexColor(value) {
  if (!value) return null;
  const cleaned = String(value).trim().replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(cleaned)) return null;
  return Number.parseInt(cleaned, 16);
}

function formatDuration(ms) {
  const totalMinutes = Math.max(0, Math.floor((ms || 0) / 60_000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours && minutes) return `${hours}h ${minutes}m`;
  if (hours) return `${hours}h`;
  return `${minutes}m`;
}

function levelFromXp(xp = 0) {
  return Math.floor(Math.sqrt(Math.max(0, xp) / 100));
}

function xpForLevel(level) {
  return 100 * Math.max(0, level) ** 2;
}

function progressBar(current, total, size = 10) {
  const ratio = total <= 0 ? 0 : Math.min(1, Math.max(0, current / total));
  const full = Math.round(ratio * size);
  return `${'█'.repeat(full)}${'░'.repeat(size - full)}`;
}

function replacePlaceholders(template, { member, guild, inviterId = null }) {
  return String(template || '')
    .replaceAll('{user}', `<@${member.id}>`)
    .replaceAll('{username}', member.user?.username || member.displayName || 'Member')
    .replaceAll('{server}', guild.name)
    .replaceAll('{memberCount}', String(guild.memberCount))
    .replaceAll('{inviter}', inviterId ? `<@${inviterId}>` : 'Unknown');
}

function hasStaffAccess(member, config) {
  if (!member) return false;
  if (member.permissions?.has(PermissionFlagsBits.Administrator) ||
      member.permissions?.has(PermissionFlagsBits.ManageGuild)) return true;
  return Boolean(config?.staffRoleId && member.roles?.cache?.has(config.staffRoleId));
}

function hasApplicationReviewAccess(member, type, config) {
  if (!member) return false;
  if (member.permissions?.has(PermissionFlagsBits.Administrator) ||
      member.permissions?.has(PermissionFlagsBits.ManageGuild)) return true;
  if (type?.reviewRoleId && member.roles?.cache?.has(type.reviewRoleId)) return true;
  return hasStaffAccess(member, config);
}

async function requireStaff(interaction) {
  const config = configured(interaction.guildId);
  if (!config) {
    await interaction.reply({ content: 'Run `/setup` in this server first.', ephemeral: true });
    return null;
  }
  if (!hasStaffAccess(interaction.member, config)) {
    await interaction.reply({ content: 'You do not have permission to use this club control.', ephemeral: true });
    return null;
  }
  return config;
}

function getLogChannelId(config, type) {
  const logs = config?.logs || {};
  const map = {
    joinLeave: logs.joinLeaveChannelId,
    messages: logs.messageChannelId,
    staff: logs.staffChannelId,
    invites: logs.inviteChannelId,
    applications: logs.applicationChannelId,
    moderation: logs.moderationChannelId,
    general: config?.logsChannelId
  };
  return map[type] || config?.logsChannelId || null;
}

async function sendLog(guild, config, type, payload) {
  const channelId = getLogChannelId(config, type);
  if (!channelId) return;
  const channel = guild.channels.cache.get(channelId);
  if (!channel?.isTextBased()) return;
  const messagePayload = typeof payload === 'string' ? { content: payload } : payload;
  await channel.send(messagePayload).catch(() => {});
}

async function setStatusChannel(guild, config, status) {
  if (!config?.statusChannelId) return;
  const channel = guild.channels.cache.get(config.statusChannelId);
  if (!channel || channel.type !== ChannelType.GuildText) return;
  const name = status === 'OPEN' ? '🟢・club-open' : '🔴・club-closed';
  if (channel.name !== name) await channel.setName(name).catch(() => {});
}

async function openClub(guild, config, { message, dj, theme, actor }) {
  const updated = upsertGuildConfig(guild.id, { status: 'OPEN', openedAt: Date.now() });
  await setStatusChannel(guild, updated, 'OPEN');
  const embed = clubEmbed(updated, `🟢 ${updated.clubName || guild.name} IS NOW OPEN`);
  const fields = [];
  if (dj) fields.push({ name: '🎧 DJ', value: dj, inline: true });
  if (theme) fields.push({ name: '✨ Theme', value: theme, inline: true });
  if (fields.length) embed.addFields(fields);
  let description = message || 'WE OUTSIDEEE 🔥';
  if (updated.robloxGame) description += `\n\n🎮 [JOIN THE CLUB](${updated.robloxGame})`;
  embed.setDescription(description);
  const channel = guild.channels.cache.get(updated.clubChannelId);
  if (channel?.isTextBased()) await channel.send({ embeds: [embed] });
  await sendLog(guild, updated, 'general', `🟢 Club opened by <@${actor}>.`);
  return updated;
}

async function closeClub(guild, config, { message, actor }) {
  const updated = upsertGuildConfig(guild.id, { status: 'CLOSED', closedAt: Date.now() });
  await setStatusChannel(guild, updated, 'CLOSED');
  const embed = clubEmbed(updated, `🔴 ${updated.clubName || guild.name} IS NOW CLOSED`, message || 'Thanks for coming out. See y’all next time 🖤');
  const channel = guild.channels.cache.get(updated.clubChannelId);
  if (channel?.isTextBased()) await channel.send({ embeds: [embed] });
  await sendLog(guild, updated, 'general', `🔴 Club closed by <@${actor}>.`);
  return updated;
}

function eventFields(event) {
  const fields = [];
  if (event.whenText) fields.push({ name: '🗓️ When', value: event.whenText, inline: true });
  if (event.startAt) fields.push({ name: '⏰ Discord Time', value: `<t:${Math.floor(event.startAt / 1000)}:F>\n<t:${Math.floor(event.startAt / 1000)}:R>`, inline: true });
  if (event.theme) fields.push({ name: '👗 Theme', value: event.theme, inline: true });
  if (event.location) fields.push({ name: '📍 Location', value: event.location, inline: true });
  if (event.host) fields.push({ name: '👑 Hosted By', value: event.host, inline: true });
  return fields;
}

function buildEventEmbed(event, config, review = false) {
  const embed = new EmbedBuilder()
    .setColor(colorInt(config?.themeColor))
    .setTitle(review ? `Event Review: ${event.title}` : `🎉 ${event.title}`)
    .addFields(eventFields(event))
    .setTimestamp();
  if (event.flyerUrl && validUrl(event.flyerUrl)) embed.setImage(event.flyerUrl);
  if (review) {
    embed.setDescription('Review what the flyer reader found. **Confirm & Post** publishes it and pings the event role. Use **Edit** if anything was read wrong.');
    if (event.rawText) embed.addFields({ name: '🔎 OCR sample', value: `\`\`\`\n${truncate(event.rawText, 800)}\n\`\`\`` });
  } else {
    const lines = [];
    if (config?.robloxGame) lines.push(`🎮 [Join the club](${config.robloxGame})`);
    lines.push('Use the buttons below to RSVP.');
    embed.setDescription(lines.join('\n\n'));
  }
  embed.setFooter({ text: config?.clubName || 'Club Network' });
  return embed;
}

async function postEvent(event, guild, config) {
  const channel = guild.channels.cache.get(event.channelId || config.eventsChannelId);
  if (!channel?.isTextBased()) throw new Error('Events channel is missing or invalid.');
  const roleId = event.pingRoleId || config.eventRoleId || null;
  const sent = await channel.send({
    content: roleId ? `${mentionRole(roleId)} 🎉 **NEW EVENT!**` : '🎉 **NEW EVENT!**',
    embeds: [buildEventEmbed(event, config, false)],
    components: eventPublicRows(event.id),
    allowedMentions: roleId ? { roles: [roleId] } : { parse: [] }
  });
  return updateEvent(event.id, {
    status: 'POSTED', postedAt: Date.now(), messageId: sent.id, channelId: sent.channelId,
    remindersSent: event.remindersSent || [], rsvp: event.rsvp || { going: [], maybe: [], no: [] },
    checkins: event.checkins || []
  });
}

function reviewPayload(event, config) {
  return { embeds: [buildEventEmbed(event, config, true)], components: eventReviewRows(event.id) };
}

function findApplicationType(guildId, value) {
  if (!value) return null;
  const types = listApplicationTypes(guildId);
  const byId = types.find(t => String(t.id) === String(value).trim());
  if (byId) return byId;
  const normalized = String(value).trim().toLowerCase();
  return types.find(t => t.name.toLowerCase() === normalized) || null;
}

function applicationAnswerEmbeds(application, type, config) {
  const answers = application.answers || [];
  const embeds = [];
  for (let i = 0; i < answers.length; i += 8) {
    const chunk = answers.slice(i, i + 8);
    const embed = clubEmbed(config, `📝 ${type?.name || 'Application'} #${application.id} — Answers ${i + 1}-${i + chunk.length}`);
    embed.addFields(chunk.map((answer, idx) => ({
      name: `${i + idx + 1}. ${truncate(answer.question, 240)}`,
      value: truncate(answer.answer || '*No answer*', 1000)
    })));
    embeds.push(embed);
  }
  if (!embeds.length) embeds.push(clubEmbed(config, `📝 Application #${application.id}`, 'No answers saved.'));
  return embeds.slice(0, 10);
}

function getApplicationReviewChannel(type, config, guild) {
  const id = type?.reviewChannelId || config?.logs?.applicationChannelId || config?.logsChannelId;
  return id ? guild.channels.cache.get(id) : null;
}

async function postApplicationReview(application, type, guild, config) {
  const channel = getApplicationReviewChannel(type, config, guild);
  if (!channel?.isTextBased()) throw new Error('No application review channel is configured.');
  const user = await client.users.fetch(application.userId).catch(() => null);
  const embed = clubEmbed(config, `📝 ${type.name} #${application.id}`)
    .setDescription(`**Applicant:** ${user ? `<@${user.id}>` : application.userId}\n**Status:** ${application.status}\n**Questions:** ${(application.answers || []).length}\n\nUse **View Answers** to privately review the full application.`)
    .addFields({ name: 'Submitted', value: `<t:${Math.floor(application.createdAt / 1000)}:F>` });
  if (type.gifUrl && validUrl(type.gifUrl)) embed.setImage(type.gifUrl);
  const sent = await channel.send({ embeds: [embed], components: applicationReviewRows(application.id) });
  updateApplication(application.id, { reviewChannelId: channel.id, reviewMessageId: sent.id });
}

async function sendMemberTemplate(member, kind, inviterId = null, test = false) {
  const config = configured(member.guild.id);
  if (!config) return;
  const settings = kind === 'welcome' ? config.welcome : config.leave;
  if (!settings?.enabled && !test) return;
  const channel = member.guild.channels.cache.get(settings?.channelId);
  if (!channel?.isTextBased()) return;
  const fallback = kind === 'welcome'
    ? 'Welcome {user} to **{server}**! You are member **#{memberCount}**. 🖤'
    : '**{username}** left **{server}**. Members: **{memberCount}**.';
  const description = replacePlaceholders(settings.message || fallback, { member, guild: member.guild, inviterId });
  const embed = clubEmbed(config, kind === 'welcome' ? '👋 WELCOME' : '👋 MEMBER LEFT', truncate(description, 4000));
  if (member.user?.displayAvatarURL) embed.setThumbnail(member.user.displayAvatarURL({ size: 256 }));
  if (settings.gifUrl && validUrl(settings.gifUrl)) embed.setImage(settings.gifUrl);
  await channel.send({ content: kind === 'welcome' ? `<@${member.id}>` : null, embeds: [embed], allowedMentions: { users: kind === 'welcome' ? [member.id] : [] } });
}

async function refreshInviteCache(guild) {
  try {
    const invites = await guild.invites.fetch();
    const map = new Map();
    for (const invite of invites.values()) {
      map.set(invite.code, { uses: invite.uses || 0, inviterId: invite.inviterId || null });
    }
    inviteCache.set(guild.id, map);
    return map;
  } catch {
    return inviteCache.get(guild.id) || new Map();
  }
}

async function detectUsedInvite(guild) {
  const before = inviteCache.get(guild.id) || new Map();
  try {
    const invites = await guild.invites.fetch();
    let used = null;
    const next = new Map();
    for (const invite of invites.values()) {
      const current = { uses: invite.uses || 0, inviterId: invite.inviterId || null };
      next.set(invite.code, current);
      const old = before.get(invite.code);
      if (old && current.uses > old.uses) used = { code: invite.code, ...current };
      if (!old && current.uses > 0) used = used || { code: invite.code, ...current };
    }
    inviteCache.set(guild.id, next);
    return used;
  } catch {
    return null;
  }
}

async function applyLevelRewards(guild, member, newLevel, config) {
  const rewards = config?.levels?.rewards || {};
  for (const [levelString, roleId] of Object.entries(rewards)) {
    const level = Number(levelString);
    if (!roleId || newLevel < level || member.roles.cache.has(roleId)) continue;
    const role = guild.roles.cache.get(roleId);
    if (role?.editable) await member.roles.add(role).catch(() => {});
  }
}

async function announceLevelUp(guild, userId, oldLevel, newLevel, config) {
  const member = await guild.members.fetch(userId).catch(() => null);
  if (!member) return;
  await applyLevelRewards(guild, member, newLevel, config);
  const channel = guild.channels.cache.get(config?.levels?.channelId);
  if (!channel?.isTextBased()) return;
  const embed = clubEmbed(config, '⭐ LEVEL UP!', `${member} reached **Level ${newLevel}**! 🎉`)
    .addFields({ name: 'Previous Level', value: String(oldLevel), inline: true }, { name: 'New Level', value: String(newLevel), inline: true });
  if (config.levels.gifUrl && validUrl(config.levels.gifUrl)) embed.setImage(config.levels.gifUrl);
  await channel.send({ embeds: [embed] }).catch(() => {});
}

async function addXp(guild, userId, amount, extra = {}) {
  const config = configured(guild.id);
  if (!config?.levels?.enabled) return null;
  const current = getLevelData(guild.id, userId);
  const oldLevel = levelFromXp(current.xp || 0);
  const updated = upsertLevelData(guild.id, userId, {
    xp: (current.xp || 0) + amount,
    messages: (current.messages || 0) + (extra.messages || 0),
    voiceMinutes: (current.voiceMinutes || 0) + (extra.voiceMinutes || 0)
  });
  const newLevel = levelFromXp(updated.xp || 0);
  if (newLevel > oldLevel) await announceLevelUp(guild, userId, oldLevel, newLevel, config);
  return updated;
}

function totalWorkedMs(guildId, userId) {
  return listGuildShifts(guildId, userId)
    .filter(s => s.status === 'CLOCKED_OUT')
    .reduce((sum, s) => sum + (s.workedMs || 0), 0);
}

function activeShiftWorkedMs(shift, now = Date.now()) {
  if (!shift) return 0;
  let breaks = shift.totalBreakMs || 0;
  if (shift.status === 'BREAK' && shift.breakStartedAt) breaks += now - shift.breakStartedAt;
  return Math.max(0, now - shift.startedAt - breaks);
}

async function staffLog(guild, config, text) {
  await sendLog(guild, config, 'staff', text);
}

client.once('ready', async () => {
  console.log(`Logged in as ${client.user.tag}`);
  client.user.setActivity('the club network');

  for (const guild of client.guilds.cache.values()) {
    await guild.commands.set(commandJSON).catch(error => console.error(`Command sync failed for ${guild.name}:`, error.message));
    await refreshInviteCache(guild);
  }
  console.log(`Synced ${commandJSON.length} commands in ${client.guilds.cache.size} server(s).`);
});

client.on('guildCreate', async guild => {
  await guild.commands.set(commandJSON).catch(() => {});
  await refreshInviteCache(guild);
});

client.on('inviteCreate', async invite => {
  await refreshInviteCache(invite.guild);
  const config = configured(invite.guild.id);
  if (!config) return;
  const embed = clubEmbed(config, '🔗 Invite Created', `**Code:** ${invite.code}\n**Created by:** ${invite.inviter ? `<@${invite.inviter.id}>` : 'Unknown'}`);
  await sendLog(invite.guild, config, 'invites', { embeds: [embed] });
});

client.on('inviteDelete', async invite => {
  await refreshInviteCache(invite.guild);
  const config = configured(invite.guild.id);
  if (!config) return;
  const embed = clubEmbed(config, '🗑️ Invite Deleted', `**Code:** ${invite.code}`);
  await sendLog(invite.guild, config, 'invites', { embeds: [embed] });
});

client.on('guildMemberAdd', async member => {
  const config = configured(member.guild.id);
  const used = await detectUsedInvite(member.guild);
  const inviterId = used?.inviterId || null;

  if (inviterId) {
    const stats = getInviteStats(member.guild.id, inviterId);
    upsertInviteStats(member.guild.id, inviterId, { real: (stats.real || 0) + 1 });
    setInviteJoin(member.guild.id, member.id, { inviterId, code: used.code, joinedAt: Date.now() });
  } else {
    setInviteJoin(member.guild.id, member.id, { inviterId: null, code: null, joinedAt: Date.now() });
  }

  if (!config) return;

  if (config.welcome?.autoRoleId) {
    const role = member.guild.roles.cache.get(config.welcome.autoRoleId);
    if (role?.editable) await member.roles.add(role).catch(() => {});
  }

  await sendMemberTemplate(member, 'welcome', inviterId);

  const joinEmbed = clubEmbed(config, '📥 MEMBER JOINED')
    .setDescription(`${member} joined **${member.guild.name}**.`)
    .addFields(
      { name: 'Account Created', value: `<t:${Math.floor(member.user.createdTimestamp / 1000)}:R>`, inline: true },
      { name: 'Invited By', value: inviterId ? `<@${inviterId}>` : 'Unknown / vanity', inline: true },
      { name: 'Members', value: String(member.guild.memberCount), inline: true }
    );
  await sendLog(member.guild, config, 'joinLeave', { embeds: [joinEmbed] });

  const inviteEmbed = clubEmbed(config, '📨 NEW INVITE JOIN')
    .setDescription(`**Joined:** ${member}\n**Invite:** ${used?.code || 'Unknown'}\n**Invited By:** ${inviterId ? `<@${inviterId}>` : 'Unknown / vanity'}`);
  if (inviterId) {
    const stats = getInviteStats(member.guild.id, inviterId);
    inviteEmbed.addFields({ name: 'Inviter Total', value: `${Math.max(0, (stats.real || 0) - (stats.left || 0) + (stats.bonus || 0))} net invites` });
  }
  await sendLog(member.guild, config, 'invites', { embeds: [inviteEmbed] });
});

client.on('guildMemberRemove', async member => {
  const config = configured(member.guild.id);
  const joinInfo = getInviteJoin(member.guild.id, member.id);
  const inviterId = joinInfo?.inviterId || null;
  if (inviterId) {
    const stats = getInviteStats(member.guild.id, inviterId);
    upsertInviteStats(member.guild.id, inviterId, { left: (stats.left || 0) + 1 });
  }
  if (!config) return;

  await sendMemberTemplate(member, 'leave', inviterId);
  const embed = clubEmbed(config, '📤 MEMBER LEFT')
    .setDescription(`**${member.user?.tag || member.id}** left **${member.guild.name}**.`)
    .addFields(
      { name: 'Invited By', value: inviterId ? `<@${inviterId}>` : 'Unknown', inline: true },
      { name: 'Members', value: String(member.guild.memberCount), inline: true }
    );
  if (member.joinedTimestamp) embed.addFields({ name: 'Joined Server', value: `<t:${Math.floor(member.joinedTimestamp / 1000)}:R>`, inline: true });
  await sendLog(member.guild, config, 'joinLeave', { embeds: [embed] });

  if (inviterId) {
    const stats = getInviteStats(member.guild.id, inviterId);
    const inviteEmbed = clubEmbed(config, '📨 INVITED MEMBER LEFT')
      .setDescription(`**Member:** ${member.user?.tag || member.id}\n**Inviter:** <@${inviterId}>\n**Net Invites:** ${Math.max(0, (stats.real || 0) - (stats.left || 0) + (stats.bonus || 0))}`);
    await sendLog(member.guild, config, 'invites', { embeds: [inviteEmbed] });
  }
});

client.on('messageCreate', async message => {
  if (!message.guild || message.author.bot) return;
  const config = configured(message.guild.id);
  if (!config?.levels?.enabled) return;
  const key = `${message.guild.id}:${message.author.id}`;
  const now = Date.now();
  const last = xpCooldowns.get(key) || 0;
  if (now - last < 60_000) return;
  xpCooldowns.set(key, now);
  const xp = 15 + Math.floor(Math.random() * 11);
  await addXp(message.guild, message.author.id, xp, { messages: 1 });
});

client.on('messageDelete', async message => {
  if (!message.guild || message.author?.bot) return;
  const config = configured(message.guild.id);
  if (!config) return;
  const embed = clubEmbed(config, '🗑️ MESSAGE DELETED')
    .addFields(
      { name: 'Author', value: message.author ? `<@${message.author.id}>` : 'Unknown', inline: true },
      { name: 'Channel', value: `<#${message.channelId}>`, inline: true },
      { name: 'Content', value: truncate(message.content || '*Content unavailable*', 1000) }
    );
  await sendLog(message.guild, config, 'messages', { embeds: [embed] });
});

client.on('messageUpdate', async (oldMessage, newMessage) => {
  if (!newMessage.guild || newMessage.author?.bot) return;
  if (oldMessage.content === newMessage.content) return;
  const config = configured(newMessage.guild.id);
  if (!config) return;
  const embed = clubEmbed(config, '✏️ MESSAGE EDITED')
    .addFields(
      { name: 'Author', value: newMessage.author ? `<@${newMessage.author.id}>` : 'Unknown', inline: true },
      { name: 'Channel', value: `<#${newMessage.channelId}>`, inline: true },
      { name: 'Before', value: truncate(oldMessage.content || '*Unavailable*', 900) },
      { name: 'After', value: truncate(newMessage.content || '*Unavailable*', 900) }
    );
  await sendLog(newMessage.guild, config, 'messages', { embeds: [embed] });
});

client.on('guildMemberUpdate', async (oldMember, newMember) => {
  const config = configured(newMember.guild.id);
  if (!config) return;
  const added = newMember.roles.cache.filter(r => !oldMember.roles.cache.has(r.id) && r.id !== newMember.guild.id);
  const removed = oldMember.roles.cache.filter(r => !newMember.roles.cache.has(r.id) && r.id !== newMember.guild.id);
  if (added.size || removed.size || oldMember.nickname !== newMember.nickname) {
    const embed = clubEmbed(config, '👤 MEMBER UPDATED').setDescription(`${newMember}`);
    if (added.size) embed.addFields({ name: 'Roles Added', value: truncate(added.map(r => r.toString()).join(', '), 1000) });
    if (removed.size) embed.addFields({ name: 'Roles Removed', value: truncate(removed.map(r => r.toString()).join(', '), 1000) });
    if (oldMember.nickname !== newMember.nickname) embed.addFields({ name: 'Nickname', value: `${oldMember.nickname || oldMember.user.username} → ${newMember.nickname || newMember.user.username}` });
    await sendLog(newMember.guild, config, 'moderation', { embeds: [embed] });
  }
});

client.on('guildBanAdd', async ban => {
  const config = configured(ban.guild.id);
  if (!config) return;
  await sendLog(ban.guild, config, 'moderation', { embeds: [clubEmbed(config, '🔨 MEMBER BANNED', `<@${ban.user.id}> (${ban.user.tag})`)] });
});

client.on('guildBanRemove', async ban => {
  const config = configured(ban.guild.id);
  if (!config) return;
  await sendLog(ban.guild, config, 'moderation', { embeds: [clubEmbed(config, '🔓 MEMBER UNBANNED', `<@${ban.user.id}> (${ban.user.tag})`)] });
});

async function startApplicationFlow(interaction, type, config) {
  const sessionKey = `${interaction.guildId}:${interaction.user.id}`;
  if (activeApplicationSessions.has(sessionKey)) {
    await interaction.reply({ content: 'You already have an application in progress.', ephemeral: true });
    return;
  }
  if (!type.isOpen) {
    await interaction.reply({ content: 'That application is currently closed.', ephemeral: true });
    return;
  }
  if (!type.questions?.length) {
    await interaction.reply({ content: 'This application does not have any questions yet.', ephemeral: true });
    return;
  }

  activeApplicationSessions.add(sessionKey);
  await interaction.deferReply({ ephemeral: true });

  let answerChannel = null;
  let fallbackChannel = null;
  try {
    try {
      answerChannel = await interaction.user.createDM();
      const intro = clubEmbed(config, `📝 ${type.name}`, type.description || 'Answer each question below. Your answers are private and will be sent to the application review team.');
      if (type.gifUrl && validUrl(type.gifUrl)) intro.setImage(type.gifUrl);
      await answerChannel.send({ embeds: [intro] });
      await interaction.editReply('📬 I sent you a DM with your application. Answer each question there.');
    } catch {
      const overwrites = [
        { id: interaction.guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
        { id: interaction.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory] }
      ];
      if (type.reviewRoleId) overwrites.push({ id: type.reviewRoleId, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory] });
      fallbackChannel = await interaction.guild.channels.create({
        name: `application-${safeName(type.name)}-${safeName(interaction.user.username)}`,
        type: ChannelType.GuildText,
        parent: interaction.channel?.parentId || null,
        permissionOverwrites: overwrites
      });
      answerChannel = fallbackChannel;
      const intro = clubEmbed(config, `📝 ${type.name}`, 'Your DMs are closed, so I made this private application channel instead. Answer each question here.');
      if (type.gifUrl && validUrl(type.gifUrl)) intro.setImage(type.gifUrl);
      await answerChannel.send({ content: `<@${interaction.user.id}>`, embeds: [intro], allowedMentions: { users: [interaction.user.id] } });
      await interaction.editReply(`🔒 Your private application channel is ready: ${fallbackChannel}`);
    }

    const answers = [];
    for (let i = 0; i < type.questions.length; i++) {
      const question = type.questions[i];
      await answerChannel.send(`**Question ${i + 1}/${type.questions.length}**\n${question}\n\n*Reply with your answer. Type \`cancel\` to stop.*`);
      let collected;
      try {
        collected = await answerChannel.awaitMessages({
          filter: m => m.author.id === interaction.user.id,
          max: 1,
          time: 10 * 60_000,
          errors: ['time']
        });
      } catch {
        await answerChannel.send('⏰ Application timed out because no answer was received for 10 minutes. You can click **Apply** again later.');
        return;
      }
      const message = collected.first();
      if (!message) return;
      if (message.content.trim().toLowerCase() === 'cancel') {
        await answerChannel.send('Application cancelled.');
        return;
      }
      const attachments = [...message.attachments.values()].map(a => a.url);
      const answer = [message.content.trim(), ...attachments].filter(Boolean).join('\n') || '*Attachment only*';
      answers.push({ question, answer: truncate(answer, 4000) });
    }

    const id = nextId('application');
    const application = saveApplication({
      id,
      typeId: type.id,
      guildId: interaction.guildId,
      userId: interaction.user.id,
      answers,
      status: 'PENDING',
      createdAt: Date.now()
    });
    await postApplicationReview(application, type, interaction.guild, config);
    await answerChannel.send(`✅ **Application submitted!**\nApplication ID: **#${id}**\nStaff will review it soon.`);
    await sendLog(interaction.guild, config, 'applications', `📝 Application #${id} (${type.name}) submitted by <@${interaction.user.id}>.`);
  } catch (error) {
    console.error('Application flow error:', error);
    if (answerChannel?.send) await answerChannel.send(`Something went wrong while submitting your application: ${error.message}`).catch(() => {});
  } finally {
    activeApplicationSessions.delete(sessionKey);
    if (fallbackChannel) {
      setTimeout(() => fallbackChannel.delete().catch(() => {}), 60_000);
    }
  }
}

async function postRolePanel(panel, channel, config) {
  const guild = channel.guild;
  const roles = (panel.roles || []).filter(item => guild.roles.cache.has(item.roleId));
  if (!roles.length) throw new Error('This role panel has no valid roles yet.');

  const embed = clubEmbed(config, `🎭 ${panel.name}`, panel.description || 'Choose your roles below.');
  if (panel.gifUrl && validUrl(panel.gifUrl)) embed.setImage(panel.gifUrl);

  const chunks = [];
  for (let i = 0; i < roles.length; i += 25) chunks.push(roles.slice(i, i + 25));

  for (let batchStart = 0; batchStart < chunks.length; batchStart += 5) {
    const rows = [];
    for (let local = 0; local < 5 && batchStart + local < chunks.length; local++) {
      const chunkIndex = batchStart + local;
      const chunk = chunks[chunkIndex];
      const menu = new StringSelectMenuBuilder()
        .setCustomId(`rolepanel:${panel.id}:${chunkIndex}`)
        .setPlaceholder(panel.singleChoice ? 'Choose one role' : 'Choose/remove roles')
        .setMinValues(0)
        .setMaxValues(panel.singleChoice ? 1 : chunk.length);
      for (const item of chunk) {
        const role = guild.roles.cache.get(item.roleId);
        const option = new StringSelectMenuOptionBuilder()
          .setLabel(truncate(item.label || role?.name || item.roleId, 100))
          .setValue(item.roleId);
        if (item.emoji) {
          try { option.setEmoji(item.emoji); } catch {}
        }
        menu.addOptions(option);
      }
      rows.push(new ActionRowBuilder().addComponents(menu));
    }
    await channel.send({ embeds: batchStart === 0 ? [embed] : [], components: rows });
  }
}

function dailyTitle(type) {
  return ({
    morning: '☀️ GOOD MORNING',
    night: '🌙 GOOD NIGHT',
    prayer: '🙏 DAILY PRAYER',
    custom: '💬 DAILY MESSAGE'
  })[type] || '💬 DAILY MESSAGE';
}

async function sendDailyMessage(item) {
  const guild = client.guilds.cache.get(item.guildId);
  if (!guild) return;
  const config = configured(guild.id);
  if (!config) return;
  const channel = guild.channels.cache.get(item.channelId);
  if (!channel?.isTextBased()) return;
  const messages = item.messages?.length ? item.messages : ['Have a great day!'];
  let index = Math.floor(Math.random() * messages.length);
  if (messages.length > 1 && index === item.lastIndex) index = (index + 1) % messages.length;
  const text = messages[index].replaceAll('{server}', guild.name);
  const embed = clubEmbed(config, dailyTitle(item.type), truncate(text, 4000));
  if (item.gifUrl && validUrl(item.gifUrl)) embed.setImage(item.gifUrl);
  const roleId = item.pingRoleId || null;
  await channel.send({
    content: roleId ? mentionRole(roleId) : null,
    embeds: [embed],
    allowedMentions: roleId ? { roles: [roleId] } : { parse: [] }
  });
  updateDailyMessage(item.id, { lastIndex: index, lastSentDate: DateTime.now().setZone(item.timezone).toFormat('yyyy-LL-dd') });
}

client.on('interactionCreate', async interaction => {
  try {
    if (interaction.isChatInputCommand()) {
      const { commandName } = interaction;

      if (commandName === 'setup') {
        const patch = {
          clubName: interaction.options.getString('club_name'),
          eventRoleId: interaction.options.getRole('event_role')?.id || undefined,
          staffRoleId: interaction.options.getRole('staff_role')?.id || undefined,
          eventsChannelId: interaction.options.getChannel('events_channel')?.id || undefined,
          clubChannelId: interaction.options.getChannel('club_channel')?.id || undefined,
          logsChannelId: interaction.options.getChannel('logs_channel')?.id || undefined,
          statusChannelId: interaction.options.getChannel('status_channel')?.id || undefined,
          robloxGame: interaction.options.getString('roblox_game') || undefined,
          themeColor: interaction.options.getString('theme_color') || undefined,
          timezone: interaction.options.getString('timezone') || undefined
        };
        Object.keys(patch).forEach(k => patch[k] === undefined && delete patch[k]);
        const config = upsertGuildConfig(interaction.guildId, patch);
        const embed = clubEmbed(config, '✅ Club Bot Setup Saved')
          .addFields(
            { name: 'Club', value: config.clubName || interaction.guild.name, inline: true },
            { name: 'Status', value: config.status || 'CLOSED', inline: true },
            { name: 'Timezone', value: config.timezone || 'America/New_York', inline: true },
            { name: 'Event Role', value: config.eventRoleId ? mentionRole(config.eventRoleId) : 'Not set', inline: true },
            { name: 'Staff Role', value: config.staffRoleId ? mentionRole(config.staffRoleId) : 'Not set', inline: true }
          );
        await interaction.reply({ embeds: [embed], ephemeral: true });
        return;
      }

      if (commandName === 'dashboard') {
        const config = await requireStaff(interaction);
        if (!config) return;
        const events = listGuildEvents(interaction.guildId, { upcomingOnly: true }).filter(e => e.status !== 'CANCELLED');
        const active = listAllShifts().filter(s => s.guildId === interaction.guildId && ['CLOCKED_IN', 'BREAK'].includes(s.status));
        const pendingApps = listApplications(interaction.guildId).filter(a => ['PENDING', 'INTERVIEW'].includes(a.status));
        const embed = clubEmbed(config, '👑 CLUB NETWORK CONTROL PANEL')
          .addFields(
            { name: 'Club', value: config.clubName || interaction.guild.name, inline: true },
            { name: 'Status', value: config.status === 'OPEN' ? '🟢 OPEN' : '🔴 CLOSED', inline: true },
            { name: 'Upcoming Events', value: String(events.length), inline: true },
            { name: 'Clocked In', value: String(active.length), inline: true },
            { name: 'Applications Waiting', value: String(pendingApps.length), inline: true },
            { name: 'Levels', value: config.levels?.enabled ? '⭐ ON' : 'OFF', inline: true }
          )
          .setDescription('Use the buttons below for your main club controls.');
        await interaction.reply({ embeds: [embed], components: dashboardRows(), ephemeral: true });
        return;
      }

      if (commandName === 'club') {
        const config = await requireStaff(interaction);
        if (!config) return;
        const sub = interaction.options.getSubcommand();
        if (sub === 'open') {
          await interaction.deferReply({ ephemeral: true });
          await openClub(interaction.guild, config, {
            message: interaction.options.getString('message'),
            dj: interaction.options.getString('dj'),
            theme: interaction.options.getString('theme'),
            actor: interaction.user.id
          });
          await interaction.editReply('🟢 Club opened.');
        } else if (sub === 'close') {
          await interaction.deferReply({ ephemeral: true });
          await closeClub(interaction.guild, config, { message: interaction.options.getString('message'), actor: interaction.user.id });
          await interaction.editReply('🔴 Club closed.');
        } else {
          const embed = clubEmbed(config, '📍 Club Status', config.status === 'OPEN' ? '🟢 **OPEN**' : '🔴 **CLOSED**');
          if (config.robloxGame) embed.addFields({ name: 'Roblox', value: `[Join Game](${config.robloxGame})` });
          await interaction.reply({ embeds: [embed], ephemeral: true });
        }
        return;
      }

      if (commandName === 'event') {
        const config = await requireStaff(interaction);
        if (!config) return;
        const sub = interaction.options.getSubcommand();

        if (sub === 'flyer') {
          const flyer = interaction.options.getAttachment('flyer');
          if (!flyer.contentType?.startsWith('image/')) {
            await interaction.reply({ content: 'Please attach an image flyer.', ephemeral: true });
            return;
          }
          await interaction.deferReply({ ephemeral: true });
          let parsed;
          try {
            const text = await readFlyer(flyer.url);
            parsed = parseFlyerText(text, config.timezone);
          } catch (error) {
            parsed = {
              title: 'Untitled Event', date: null, time: null, whenText: null,
              startAt: null, theme: null, location: null, host: null,
              rawText: `OCR error: ${error.message}`
            };
          }
          const id = nextId('event');
          const event = saveEvent({
            id,
            guildId: interaction.guildId,
            creatorId: interaction.user.id,
            title: parsed.title || 'Untitled Event',
            date: parsed.date,
            time: parsed.time,
            whenText: parsed.whenText,
            startAt: parsed.startAt,
            theme: parsed.theme,
            location: parsed.location,
            host: parsed.host,
            rawText: parsed.rawText,
            flyerUrl: flyer.url,
            pingRoleId: interaction.options.getRole('ping_role')?.id || config.eventRoleId || null,
            channelId: interaction.options.getChannel('channel')?.id || config.eventsChannelId || interaction.channelId,
            status: 'PENDING',
            createdAt: Date.now(),
            remindersSent: [],
            rsvp: { going: [], maybe: [], no: [] },
            checkins: []
          });
          await interaction.editReply(reviewPayload(event, config));
          return;
        }

        if (sub === 'manual') {
          const whenText = interaction.options.getString('when');
          const flyer = interaction.options.getAttachment('flyer');
          const id = nextId('event');
          const event = saveEvent({
            id,
            guildId: interaction.guildId,
            creatorId: interaction.user.id,
            title: interaction.options.getString('name'),
            whenText,
            startAt: parseWhenToMillis(whenText, config.timezone),
            theme: interaction.options.getString('theme'),
            location: interaction.options.getString('location'),
            host: interaction.options.getString('host'),
            flyerUrl: flyer?.url || null,
            pingRoleId: interaction.options.getRole('ping_role')?.id || config.eventRoleId || null,
            channelId: interaction.options.getChannel('channel')?.id || config.eventsChannelId || interaction.channelId,
            status: 'PENDING',
            createdAt: Date.now(),
            remindersSent: [],
            rsvp: { going: [], maybe: [], no: [] },
            checkins: []
          });
          await interaction.reply({ ...reviewPayload(event, config), ephemeral: true });
          return;
        }

        if (sub === 'list') {
          const events = listGuildEvents(interaction.guildId, { upcomingOnly: true }).filter(e => e.status !== 'CANCELLED').slice(0, 10);
          const embed = clubEmbed(config, '🎉 Upcoming Events');
          if (!events.length) embed.setDescription('No upcoming events saved yet.');
          else embed.setDescription(events.map(e => {
            const when = e.startAt ? `<t:${Math.floor(e.startAt / 1000)}:F>` : (e.whenText || 'Time not detected');
            return `**#${e.id} — ${e.title}**\n${when} • ${e.status}`;
          }).join('\n\n'));
          await interaction.reply({ embeds: [embed], ephemeral: true });
          return;
        }
      }

      if (commandName === 'announce') {
        const config = await requireStaff(interaction);
        if (!config) return;
        const channel = interaction.options.getChannel('channel') || interaction.channel;
        const role = interaction.options.getRole('ping_role');
        const image = interaction.options.getAttachment('image');
        const embed = clubEmbed(config, interaction.options.getString('title') || '📢 Announcement', interaction.options.getString('message'));
        if (image?.contentType?.startsWith('image/')) embed.setImage(image.url);
        await channel.send({
          content: role ? mentionRole(role.id) : null,
          embeds: [embed],
          allowedMentions: role ? { roles: [role.id] } : { parse: [] }
        });
        await sendLog(interaction.guild, config, 'general', `📢 Announcement posted by <@${interaction.user.id}> in <#${channel.id}>.`);
        await interaction.reply({ content: `Announcement posted in ${channel}.`, ephemeral: true });
        return;
      }

      if (commandName === 'ticket-panel') {
        const config = configured(interaction.guildId) || upsertGuildConfig(interaction.guildId, { clubName: interaction.guild.name });
        const channel = interaction.options.getChannel('channel') || interaction.channel;
        const embed = clubEmbed(config, '🎟️ Support Tickets', 'Need help? Press **Open Ticket** below and staff will get to you.');
        await channel.send({ embeds: [embed], components: ticketPanelRow() });
        await interaction.reply({ content: `Ticket panel posted in ${channel}.`, ephemeral: true });
        return;
      }

      if (commandName === 'staff') {
        const config = await requireStaff(interaction);
        if (!config) return;
        const sub = interaction.options.getSubcommand();

        if (sub === 'list') {
          const role = config.staffRoleId ? interaction.guild.roles.cache.get(config.staffRoleId) : null;
          const embed = clubEmbed(config, '👑 Staff List');
          if (!role) embed.setDescription('No staff role is configured. Run `/setup` and set `staff_role`.');
          else {
            const members = [...role.members.values()].slice(0, 50);
            embed.setDescription(members.length ? members.map(m => `• ${m}`).join('\n') : 'No members currently have the staff role.');
          }
          await interaction.reply({ embeds: [embed], ephemeral: true });
          return;
        }

        if (sub === 'add' || sub === 'remove') {
          const user = interaction.options.getUser('member');
          const member = await interaction.guild.members.fetch(user.id);
          const role = interaction.options.getRole('role') || (config.staffRoleId ? interaction.guild.roles.cache.get(config.staffRoleId) : null);
          if (!role) {
            await interaction.reply({ content: 'No role selected and no default staff role is configured.', ephemeral: true });
            return;
          }
          if (!role.editable) {
            await interaction.reply({ content: 'I cannot manage that role. Move my bot role above it in Server Settings → Roles.', ephemeral: true });
            return;
          }
          if (sub === 'add') {
            await member.roles.add(role);
            await staffLog(interaction.guild, config, `👑 <@${interaction.user.id}> added ${role} to ${member}.`);
            await interaction.reply({ content: `Added ${role} to ${member}.`, ephemeral: true });
          } else {
            await member.roles.remove(role);
            await staffLog(interaction.guild, config, `👑 <@${interaction.user.id}> removed ${role} from ${member}.`);
            await interaction.reply({ content: `Removed ${role} from ${member}.`, ephemeral: true });
          }
          return;
        }

        if (sub === 'register') {
          const targetUser = interaction.options.getUser('member') || interaction.user;
          const target = await interaction.guild.members.fetch(targetUser.id);
          const isSelf = target.id === interaction.user.id;
          const manager = interaction.member.permissions.has(PermissionFlagsBits.ManageGuild) || interaction.member.permissions.has(PermissionFlagsBits.Administrator);
          if (!isSelf && !manager) {
            await interaction.reply({ content: 'Only managers can register another staff member.', ephemeral: true });
            return;
          }
          if (!hasStaffAccess(target, config) && !manager) {
            await interaction.reply({ content: 'You need the configured staff role before registering for clock-ins.', ephemeral: true });
            return;
          }
          const rankRole = interaction.options.getRole('rank_role');
          if (rankRole && !manager && !target.roles.cache.has(rankRole.id)) {
            await interaction.reply({ content: 'You can only register a rank role you currently have.', ephemeral: true });
            return;
          }
          const profile = upsertStaffProfile(interaction.guildId, target.id, {
            robloxUsername: interaction.options.getString('roblox_username'),
            robloxId: interaction.options.getString('roblox_id') || null,
            rankRoleId: rankRole?.id || config.staffRoleId || null,
            registeredBy: interaction.user.id,
            registeredAt: Date.now()
          });
          await staffLog(interaction.guild, config, `🎮 Staff registration: ${target} → Roblox **${profile.robloxUsername}**${profile.robloxId ? ` (${profile.robloxId})` : ''}.`);
          await interaction.reply({ content: `✅ ${target} is registered for staff clock-ins as **${profile.robloxUsername}**.`, ephemeral: true });
          return;
        }

        if (sub === 'profile') {
          const targetUser = interaction.options.getUser('member') || interaction.user;
          const profile = getStaffProfile(interaction.guildId, targetUser.id);
          if (!profile) {
            await interaction.reply({ content: 'That member has not registered a Roblox staff profile yet.', ephemeral: true });
            return;
          }
          const total = totalWorkedMs(interaction.guildId, targetUser.id);
          const active = getActiveShift(interaction.guildId, targetUser.id);
          const embed = clubEmbed(config, '👑 Staff Profile')
            .setDescription(`<@${targetUser.id}>`)
            .addFields(
              { name: 'Roblox Username', value: profile.robloxUsername || 'Not set', inline: true },
              { name: 'Roblox ID', value: profile.robloxId || 'Not set', inline: true },
              { name: 'Rank Role', value: profile.rankRoleId ? mentionRole(profile.rankRoleId) : 'Not set', inline: true },
              { name: 'Total Hours', value: formatDuration(total), inline: true },
              { name: 'Current Status', value: active ? (active.status === 'BREAK' ? '☕ On Break' : '🟢 Clocked In') : '🔴 Clocked Out', inline: true }
            );
          await interaction.reply({ embeds: [embed], ephemeral: true });
          return;
        }

        if (sub === 'hours') {
          const targetUser = interaction.options.getUser('member') || interaction.user;
          const shifts = listGuildShifts(interaction.guildId, targetUser.id).filter(s => s.status === 'CLOCKED_OUT');
          const total = shifts.reduce((sum, s) => sum + (s.workedMs || 0), 0);
          const recent = shifts.slice(0, 8);
          const embed = clubEmbed(config, `⏱️ Staff Hours — ${targetUser.username}`, `**Total:** ${formatDuration(total)}\n**Completed shifts:** ${shifts.length}`);
          if (recent.length) embed.addFields({
            name: 'Recent Shifts',
            value: recent.map(s => `• <t:${Math.floor(s.startedAt / 1000)}:d> — ${formatDuration(s.workedMs || 0)}${s.notes ? ` — ${truncate(s.notes, 80)}` : ''}`).join('\n')
          });
          await interaction.reply({ embeds: [embed], ephemeral: true });
          return;
        }

        if (sub === 'active') {
          const active = listAllShifts().filter(s => s.guildId === interaction.guildId && ['CLOCKED_IN', 'BREAK'].includes(s.status));
          const embed = clubEmbed(config, '🟢 Currently Clocked In');
          embed.setDescription(active.length ? active.map(s => {
            const profile = getStaffProfile(interaction.guildId, s.userId);
            return `• <@${s.userId}> — ${s.status === 'BREAK' ? '☕ Break' : '🟢 Working'} — ${profile?.robloxUsername || 'Roblox not registered'} — ${formatDuration(activeShiftWorkedMs(s))}`;
          }).join('\n') : 'Nobody is clocked in right now.');
          await interaction.reply({ embeds: [embed], ephemeral: true });
          return;
        }
      }

      if (commandName === 'clock-panel') {
        const config = configured(interaction.guildId) || upsertGuildConfig(interaction.guildId, { clubName: interaction.guild.name });
        const channel = interaction.options.getChannel('channel') || interaction.channel;
        const embed = clubEmbed(config, '⏱️ STAFF CLOCK-IN', 'Register your Roblox account with `/staff register`, then use the buttons below for your shift.');
        await channel.send({ embeds: [embed], components: clockPanelRows() });
        upsertGuildConfig(interaction.guildId, { staff: { clockChannelId: channel.id } });
        await interaction.reply({ content: `Clock-in panel posted in ${channel}.`, ephemeral: true });
        return;
      }

      if (commandName === 'application') {
        const config = configured(interaction.guildId) || upsertGuildConfig(interaction.guildId, { clubName: interaction.guild.name });
        const sub = interaction.options.getSubcommand();

        if (sub === 'create') {
          const id = nextId('applicationType');
          const type = saveApplicationType({
            id,
            guildId: interaction.guildId,
            name: interaction.options.getString('name'),
            description: interaction.options.getString('description') || null,
            gifUrl: interaction.options.getString('gif_url') || null,
            questions: [],
            isOpen: true,
            createdAt: Date.now(),
            createdBy: interaction.user.id
          });
          await interaction.reply({ content: `✅ Created **${type.name}** with ID **${type.id}**. Add questions with \`/application add-question\`.`, ephemeral: true });
          return;
        }

        const appValue = interaction.options.getString('application');
        const type = appValue ? findApplicationType(interaction.guildId, appValue) : null;

        if (['add-question', 'remove-question', 'configure', 'panel', 'toggle', 'delete'].includes(sub) && !type) {
          await interaction.reply({ content: 'I could not find that application. Use `/application list` to see IDs and names.', ephemeral: true });
          return;
        }

        if (sub === 'add-question') {
          const questions = [...(type.questions || []), interaction.options.getString('question')];
          updateApplicationType(type.id, { questions });
          await interaction.reply({ content: `✅ Added question **#${questions.length}** to **${type.name}**.`, ephemeral: true });
          return;
        }

        if (sub === 'remove-question') {
          const number = interaction.options.getInteger('number');
          const questions = [...(type.questions || [])];
          if (number > questions.length) {
            await interaction.reply({ content: `That application only has ${questions.length} question(s).`, ephemeral: true });
            return;
          }
          const removed = questions.splice(number - 1, 1)[0];
          updateApplicationType(type.id, { questions });
          await interaction.reply({ content: `🗑️ Removed question #${number}: **${truncate(removed, 200)}**`, ephemeral: true });
          return;
        }

        if (sub === 'configure') {
          const patch = {};
          const reviewChannel = interaction.options.getChannel('review_channel');
          const reviewRole = interaction.options.getRole('review_role');
          const acceptRole = interaction.options.getRole('accept_role');
          const gifUrl = interaction.options.getString('gif_url');
          if (reviewChannel) patch.reviewChannelId = reviewChannel.id;
          if (reviewRole) patch.reviewRoleId = reviewRole.id;
          if (acceptRole) patch.acceptRoleId = acceptRole.id;
          if (gifUrl) patch.gifUrl = gifUrl;
          const updated = updateApplicationType(type.id, patch);
          await interaction.reply({
            content: `✅ Updated **${updated.name}**.\nReview Channel: ${updated.reviewChannelId ? `<#${updated.reviewChannelId}>` : 'Not set'}\nReview Role: ${updated.reviewRoleId ? mentionRole(updated.reviewRoleId) : 'Staff/Managers'}\nAccepted Role: ${updated.acceptRoleId ? mentionRole(updated.acceptRoleId) : 'None'}`,
            ephemeral: true
          });
          return;
        }

        if (sub === 'panel') {
          const reviewChannel = getApplicationReviewChannel(type, config, interaction.guild);
          if (!reviewChannel?.isTextBased()) {
            await interaction.reply({ content: 'Set a review channel first with `/application configure` or `/logs setup`.', ephemeral: true });
            return;
          }
          if (!type.questions?.length) {
            await interaction.reply({ content: 'Add at least one question before posting the application panel.', ephemeral: true });
            return;
          }
          const channel = interaction.options.getChannel('channel') || interaction.channel;
          const embed = clubEmbed(config, `📝 ${type.name}`, type.description || 'Click **Apply** below to start a private application.');
          embed.addFields({ name: 'Status', value: type.isOpen ? '🟢 OPEN' : '🔴 CLOSED', inline: true }, { name: 'Questions', value: String(type.questions.length), inline: true });
          if (type.gifUrl && validUrl(type.gifUrl)) embed.setImage(type.gifUrl);
          await channel.send({ embeds: [embed], components: applicationPanelRows(type.id) });
          await interaction.reply({ content: `Application panel posted in ${channel}.`, ephemeral: true });
          return;
        }

        if (sub === 'toggle') {
          const open = interaction.options.getBoolean('open');
          updateApplicationType(type.id, { isOpen: open });
          await interaction.reply({ content: `${open ? '🟢 Opened' : '🔴 Closed'} **${type.name}**.`, ephemeral: true });
          return;
        }

        if (sub === 'list') {
          const types = listApplicationTypes(interaction.guildId);
          const embed = clubEmbed(config, '📝 Custom Applications');
          embed.setDescription(types.length ? types.map(t => `**#${t.id} — ${t.name}** • ${t.isOpen ? '🟢 Open' : '🔴 Closed'} • ${(t.questions || []).length} questions${t.reviewChannelId ? ` • <#${t.reviewChannelId}>` : ''}`).join('\n') : 'No custom applications yet.');
          await interaction.reply({ embeds: [embed], ephemeral: true });
          return;
        }

        if (sub === 'delete') {
          deleteApplicationType(type.id);
          await interaction.reply({ content: `🗑️ Deleted application builder **${type.name}**. Existing submitted applications stay in history.`, ephemeral: true });
          return;
        }
      }

      if (commandName === 'welcome') {
        const config = configured(interaction.guildId) || upsertGuildConfig(interaction.guildId, { clubName: interaction.guild.name });
        const sub = interaction.options.getSubcommand();
        if (sub === 'setup') {
          const current = config.welcome || {};
          const updated = upsertGuildConfig(interaction.guildId, {
            welcome: {
              ...current,
              channelId: interaction.options.getChannel('channel').id,
              message: interaction.options.getString('message') ?? current.message,
              gifUrl: interaction.options.getString('gif_url') ?? current.gifUrl,
              autoRoleId: interaction.options.getRole('auto_role')?.id ?? current.autoRoleId,
              enabled: interaction.options.getBoolean('enabled') ?? true
            }
          });
          await interaction.reply({ content: `✅ Welcome messages are ${updated.welcome.enabled ? 'ON' : 'OFF'} in <#${updated.welcome.channelId}>.`, ephemeral: true });
        } else {
          await sendMemberTemplate(interaction.member, 'welcome', interaction.user.id, true);
          await interaction.reply({ content: '✅ Sent a test welcome message.', ephemeral: true });
        }
        return;
      }

      if (commandName === 'leave') {
        const config = configured(interaction.guildId) || upsertGuildConfig(interaction.guildId, { clubName: interaction.guild.name });
        const sub = interaction.options.getSubcommand();
        if (sub === 'setup') {
          const current = config.leave || {};
          const updated = upsertGuildConfig(interaction.guildId, {
            leave: {
              ...current,
              channelId: interaction.options.getChannel('channel').id,
              message: interaction.options.getString('message') ?? current.message,
              gifUrl: interaction.options.getString('gif_url') ?? current.gifUrl,
              enabled: interaction.options.getBoolean('enabled') ?? true
            }
          });
          await interaction.reply({ content: `✅ Leave messages are ${updated.leave.enabled ? 'ON' : 'OFF'} in <#${updated.leave.channelId}>.`, ephemeral: true });
        } else {
          await sendMemberTemplate(interaction.member, 'leave', interaction.user.id, true);
          await interaction.reply({ content: '✅ Sent a test leave message.', ephemeral: true });
        }
        return;
      }

      if (commandName === 'levels') {
        const config = configured(interaction.guildId) || upsertGuildConfig(interaction.guildId, { clubName: interaction.guild.name });
        const sub = interaction.options.getSubcommand();
        if (sub === 'setup') {
          const channel = interaction.options.getChannel('channel');
          const gifUrl = interaction.options.getString('gif_url');
          const updated = upsertGuildConfig(interaction.guildId, {
            levels: {
              ...(config.levels || {}),
              enabled: interaction.options.getBoolean('enabled'),
              channelId: channel?.id || config.levels?.channelId || null,
              gifUrl: gifUrl ?? config.levels?.gifUrl ?? null
            }
          });
          await interaction.reply({ content: `⭐ Levels are now **${updated.levels.enabled ? 'ON' : 'OFF'}**${updated.levels.channelId ? ` • level-ups in <#${updated.levels.channelId}>` : ''}.`, ephemeral: true });
          return;
        }
        if (sub === 'reward-add') {
          const level = interaction.options.getInteger('level');
          const role = interaction.options.getRole('role');
          const latest = configured(interaction.guildId);
          const rewards = { ...(latest.levels?.rewards || {}), [level]: role.id };
          upsertGuildConfig(interaction.guildId, { levels: { ...(latest.levels || {}), rewards } });
          await interaction.reply({ content: `✅ Level **${level}** will now reward ${role}.`, ephemeral: true });
          return;
        }
        if (sub === 'reward-remove') {
          const level = interaction.options.getInteger('level');
          const latest = configured(interaction.guildId);
          const rewards = { ...(latest.levels?.rewards || {}) };
          delete rewards[String(level)];
          upsertGuildConfig(interaction.guildId, { levels: { ...(latest.levels || {}), rewards } });
          await interaction.reply({ content: `🗑️ Removed the Level ${level} reward.`, ephemeral: true });
          return;
        }
      }

      if (commandName === 'rank') {
        const config = configured(interaction.guildId) || { themeColor: '#00D9D9', clubName: interaction.guild.name };
        const user = interaction.options.getUser('member') || interaction.user;
        const data = getLevelData(interaction.guildId, user.id);
        const level = levelFromXp(data.xp || 0);
        const floor = xpForLevel(level);
        const next = xpForLevel(level + 1);
        const currentProgress = (data.xp || 0) - floor;
        const needed = next - floor;
        const board = listGuildLevels(interaction.guildId);
        const rank = board.findIndex(x => x.userId === user.id) + 1;
        const invites = getInviteStats(interaction.guildId, user.id);
        const embed = clubEmbed(config, `⭐ ${user.username}'s Profile`)
          .setThumbnail(user.displayAvatarURL({ size: 256 }))
          .addFields(
            { name: 'Level', value: String(level), inline: true },
            { name: 'XP', value: String(data.xp || 0), inline: true },
            { name: 'Server Rank', value: rank > 0 ? `#${rank}` : 'Unranked', inline: true },
            { name: 'Progress', value: `${progressBar(currentProgress, needed)} ${currentProgress}/${needed}` },
            { name: 'Messages', value: String(data.messages || 0), inline: true },
            { name: 'Voice Minutes', value: String(data.voiceMinutes || 0), inline: true },
            { name: 'Net Invites', value: String(Math.max(0, (invites.real || 0) - (invites.left || 0) + (invites.bonus || 0))), inline: true }
          );
        await interaction.reply({ embeds: [embed] });
        return;
      }

      if (commandName === 'leaderboard') {
        const config = configured(interaction.guildId) || { themeColor: '#00D9D9', clubName: interaction.guild.name };
        const board = listGuildLevels(interaction.guildId).slice(0, 10);
        const embed = clubEmbed(config, '🏆 XP LEADERBOARD');
        embed.setDescription(board.length ? board.map((item, i) => `${['🥇', '🥈', '🥉'][i] || `${i + 1}.`} <@${item.userId}> — **Level ${levelFromXp(item.xp || 0)}** • ${item.xp || 0} XP`).join('\n') : 'No XP activity yet.');
        await interaction.reply({ embeds: [embed] });
        return;
      }

      if (commandName === 'logs') {
        const config = configured(interaction.guildId) || upsertGuildConfig(interaction.guildId, { clubName: interaction.guild.name });
        const current = config.logs || {};
        const patch = {
          joinLeaveChannelId: interaction.options.getChannel('join_leave')?.id ?? current.joinLeaveChannelId,
          messageChannelId: interaction.options.getChannel('messages')?.id ?? current.messageChannelId,
          staffChannelId: interaction.options.getChannel('staff')?.id ?? current.staffChannelId,
          inviteChannelId: interaction.options.getChannel('invites')?.id ?? current.inviteChannelId,
          applicationChannelId: interaction.options.getChannel('applications')?.id ?? current.applicationChannelId,
          moderationChannelId: interaction.options.getChannel('moderation')?.id ?? current.moderationChannelId
        };
        upsertGuildConfig(interaction.guildId, { logs: patch });
        await interaction.reply({ content: '✅ Log channels updated. You can run `/logs setup` again anytime to change individual channels.', ephemeral: true });
        return;
      }

      if (commandName === 'invites') {
        const sub = interaction.options.getSubcommand();
        if (sub === 'stats') {
          const user = interaction.options.getUser('member') || interaction.user;
          const stats = getInviteStats(interaction.guildId, user.id);
          const net = Math.max(0, (stats.real || 0) - (stats.left || 0) + (stats.bonus || 0));
          const config = configured(interaction.guildId) || { themeColor: '#00D9D9', clubName: interaction.guild.name };
          const embed = clubEmbed(config, `📨 Invite Stats — ${user.username}`)
            .addFields(
              { name: 'Real Invites', value: String(stats.real || 0), inline: true },
              { name: 'Left', value: String(stats.left || 0), inline: true },
              { name: 'Bonus', value: String(stats.bonus || 0), inline: true },
              { name: 'Net Invites', value: String(net), inline: true }
            );
          await interaction.reply({ embeds: [embed] });
          return;
        }
        if (sub === 'bonus') {
          if (!interaction.member.permissions.has(PermissionFlagsBits.ManageGuild)) {
            await interaction.reply({ content: 'Manage Server permission is required to change bonus invites.', ephemeral: true });
            return;
          }
          const user = interaction.options.getUser('member');
          const amount = interaction.options.getInteger('amount');
          const stats = getInviteStats(interaction.guildId, user.id);
          const updated = upsertInviteStats(interaction.guildId, user.id, { bonus: (stats.bonus || 0) + amount });
          await interaction.reply({ content: `✅ ${user} now has **${updated.bonus || 0} bonus invite(s)**.`, ephemeral: true });
          return;
        }
      }

      if (commandName === 'inviteleaderboard') {
        const config = configured(interaction.guildId) || { themeColor: '#00D9D9', clubName: interaction.guild.name };
        const board = listGuildInviteStats(interaction.guildId).slice(0, 10);
        const embed = clubEmbed(config, '🏆 INVITE LEADERBOARD');
        embed.setDescription(board.length ? board.map((item, i) => {
          const net = Math.max(0, (item.real || 0) - (item.left || 0) + (item.bonus || 0));
          return `${['🥇', '🥈', '🥉'][i] || `${i + 1}.`} <@${item.userId}> — **${net}**`;
        }).join('\n') : 'No tracked invites yet.');
        await interaction.reply({ embeds: [embed] });
        return;
      }

      if (commandName === 'customrole') {
        const sub = interaction.options.getSubcommand();
        if (sub === 'create') {
          const color = parseHexColor(interaction.options.getString('color'));
          const role = await interaction.guild.roles.create({
            name: interaction.options.getString('name'),
            color: color ?? undefined,
            mentionable: interaction.options.getBoolean('mentionable') ?? false,
            hoist: interaction.options.getBoolean('hoist') ?? false,
            reason: `Created by ${interaction.user.tag} through TBE Club Bot`
          });
          await interaction.reply({ content: `✅ Created ${role}.`, ephemeral: true });
          return;
        }

        const role = interaction.options.getRole('role');
        if (!role || role.id === interaction.guild.id) {
          await interaction.reply({ content: 'Choose a valid role.', ephemeral: true });
          return;
        }
        if (!role.editable) {
          await interaction.reply({ content: 'I cannot manage that role. Move my bot role above it first.', ephemeral: true });
          return;
        }

        if (sub === 'delete') {
          const name = role.name;
          await role.delete(`Deleted by ${interaction.user.tag}`);
          await interaction.reply({ content: `🗑️ Deleted **${name}**.`, ephemeral: true });
          return;
        }

        const member = await interaction.guild.members.fetch(interaction.options.getUser('member').id);
        if (sub === 'give') {
          await member.roles.add(role);
          await interaction.reply({ content: `✅ Gave ${role} to ${member}.`, ephemeral: true });
        } else {
          await member.roles.remove(role);
          await interaction.reply({ content: `✅ Removed ${role} from ${member}.`, ephemeral: true });
        }
        return;
      }

      if (commandName === 'rolepanel') {
        const config = configured(interaction.guildId) || upsertGuildConfig(interaction.guildId, { clubName: interaction.guild.name });
        const sub = interaction.options.getSubcommand();
        if (sub === 'create') {
          const id = nextId('rolePanel');
          const panel = saveRolePanel({
            id,
            guildId: interaction.guildId,
            name: interaction.options.getString('name'),
            description: interaction.options.getString('description') || null,
            gifUrl: interaction.options.getString('gif_url') || null,
            singleChoice: interaction.options.getBoolean('single_choice') ?? false,
            roles: [],
            createdAt: Date.now()
          });
          await interaction.reply({ content: `✅ Created role panel **#${panel.id} — ${panel.name}**. Add roles with \`/rolepanel add\`.`, ephemeral: true });
          return;
        }

        if (sub === 'list') {
          const panels = listRolePanels(interaction.guildId);
          const embed = clubEmbed(config, '🎭 Role Panels');
          embed.setDescription(panels.length ? panels.map(p => `**#${p.id} — ${p.name}** • ${(p.roles || []).length} roles • ${p.singleChoice ? 'single choice' : 'multi choice'}`).join('\n') : 'No role panels yet.');
          await interaction.reply({ embeds: [embed], ephemeral: true });
          return;
        }

        const panelId = interaction.options.getInteger('panel_id');
        const panel = getRolePanel(panelId);
        if (!panel || panel.guildId !== interaction.guildId) {
          await interaction.reply({ content: 'Role panel not found.', ephemeral: true });
          return;
        }

        if (sub === 'add') {
          const role = interaction.options.getRole('role');
          if (panel.roles?.some(r => r.roleId === role.id)) {
            await interaction.reply({ content: 'That role is already in this panel.', ephemeral: true });
            return;
          }
          const roles = [...(panel.roles || []), {
            roleId: role.id,
            label: interaction.options.getString('label') || role.name,
            emoji: interaction.options.getString('emoji') || null
          }];
          updateRolePanel(panel.id, { roles });
          await interaction.reply({ content: `✅ Added ${role} to **${panel.name}**. The bot can store as many panel roles as Discord allows in the server; it automatically splits large panels across menus/messages.`, ephemeral: true });
          return;
        }

        if (sub === 'remove') {
          const role = interaction.options.getRole('role');
          updateRolePanel(panel.id, { roles: (panel.roles || []).filter(r => r.roleId !== role.id) });
          await interaction.reply({ content: `🗑️ Removed ${role} from **${panel.name}**.`, ephemeral: true });
          return;
        }

        if (sub === 'post') {
          const channel = interaction.options.getChannel('channel');
          await postRolePanel(panel, channel, config);
          await interaction.reply({ content: `✅ Posted **${panel.name}** in ${channel}.`, ephemeral: true });
          return;
        }

        if (sub === 'delete') {
          deleteRolePanel(panel.id);
          await interaction.reply({ content: `🗑️ Deleted role panel **${panel.name}**. Existing Discord roles were not deleted.`, ephemeral: true });
          return;
        }
      }

      if (commandName === 'daily') {
        const config = configured(interaction.guildId) || upsertGuildConfig(interaction.guildId, { clubName: interaction.guild.name });
        const sub = interaction.options.getSubcommand();

        if (sub === 'create') {
          const time = interaction.options.getString('time');
          if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
            await interaction.reply({ content: 'Time must use 24-hour `HH:MM` format, like `09:00` or `22:30`.', ephemeral: true });
            return;
          }
          const timezone = interaction.options.getString('timezone') || config.timezone || 'America/New_York';
          if (!DateTime.now().setZone(timezone).isValid) {
            await interaction.reply({ content: 'That timezone is not valid. Example: `America/New_York`.', ephemeral: true });
            return;
          }
          const id = nextId('dailyMessage');
          const item = saveDailyMessage({
            id,
            guildId: interaction.guildId,
            name: interaction.options.getString('name'),
            type: interaction.options.getString('type'),
            channelId: interaction.options.getChannel('channel').id,
            time,
            timezone,
            pingRoleId: interaction.options.getRole('ping_role')?.id || null,
            gifUrl: interaction.options.getString('gif_url') || null,
            messages: [interaction.options.getString('message')],
            enabled: true,
            lastSentDate: null,
            lastIndex: null,
            createdAt: Date.now()
          });
          await interaction.reply({ content: `✅ Created **#${item.id} — ${item.name}** for **${item.time} ${item.timezone}** every day.`, ephemeral: true });
          return;
        }

        if (sub === 'list') {
          const items = listDailyMessages(interaction.guildId);
          const embed = clubEmbed(config, '⏰ Daily Message Manager');
          embed.setDescription(items.length ? items.map(i => `**#${i.id} — ${i.name}** • ${dailyTitle(i.type)} • ${i.time} ${i.timezone} • ${i.enabled ? '🟢 ON' : '🔴 OFF'} • ${(i.messages || []).length} message(s)`).join('\n') : 'No daily scheduled messages yet.');
          await interaction.reply({ embeds: [embed], ephemeral: true });
          return;
        }

        const scheduleId = interaction.options.getInteger('schedule_id');
        const item = getDailyMessage(scheduleId);
        if (!item || item.guildId !== interaction.guildId) {
          await interaction.reply({ content: 'Schedule not found.', ephemeral: true });
          return;
        }

        if (sub === 'add-message') {
          const messages = [...(item.messages || []), interaction.options.getString('message')];
          updateDailyMessage(item.id, { messages });
          await interaction.reply({ content: `✅ Added another message. **${item.name}** now rotates between ${messages.length} messages.`, ephemeral: true });
          return;
        }

        if (sub === 'remove-message') {
          const number = interaction.options.getInteger('number');
          const messages = [...(item.messages || [])];
          if (number > messages.length) {
            await interaction.reply({ content: `That schedule only has ${messages.length} message(s).`, ephemeral: true });
            return;
          }
          if (messages.length <= 1) {
            await interaction.reply({ content: 'A schedule needs at least one message. Add another message before removing this one.', ephemeral: true });
            return;
          }
          messages.splice(number - 1, 1);
          updateDailyMessage(item.id, { messages, lastIndex: null });
          await interaction.reply({ content: `🗑️ Removed message #${number}. **${item.name}** now has ${messages.length} message(s).`, ephemeral: true });
          return;
        }

        if (sub === 'edit') {
          const patch = {};
          const channel = interaction.options.getChannel('channel');
          const time = interaction.options.getString('time');
          const timezone = interaction.options.getString('timezone');
          const pingRole = interaction.options.getRole('ping_role');
          const gifUrl = interaction.options.getString('gif_url');
          if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
            await interaction.reply({ content: 'Time must use 24-hour `HH:MM` format.', ephemeral: true });
            return;
          }
          if (timezone && !DateTime.now().setZone(timezone).isValid) {
            await interaction.reply({ content: 'That timezone is not valid. Example: `America/New_York`.', ephemeral: true });
            return;
          }
          if (channel) patch.channelId = channel.id;
          if (time) patch.time = time;
          if (timezone) patch.timezone = timezone;
          if (pingRole) patch.pingRoleId = pingRole.id;
          if (gifUrl) patch.gifUrl = gifUrl;
          const updated = updateDailyMessage(item.id, patch);
          await interaction.reply({ content: `✅ Updated **${updated.name}** — ${updated.time} ${updated.timezone}.`, ephemeral: true });
          return;
        }

        if (sub === 'toggle') {
          const enabled = interaction.options.getBoolean('enabled');
          updateDailyMessage(item.id, { enabled });
          await interaction.reply({ content: `${enabled ? '🟢 Enabled' : '🔴 Disabled'} **${item.name}**.`, ephemeral: true });
          return;
        }

        if (sub === 'delete') {
          deleteDailyMessage(item.id);
          await interaction.reply({ content: `🗑️ Deleted **${item.name}**.`, ephemeral: true });
          return;
        }
      }

      if (commandName === 'network') {
        const configs = listGuildConfigs().filter(c => client.guilds.cache.has(c.guildId)).slice(0, 25);
        const current = configured(interaction.guildId) || { themeColor: '#00D9D9', clubName: 'Club Network' };
        const embed = clubEmbed(current, '🌐 CLUB NETWORK');
        if (!configs.length) embed.setDescription('No configured club servers yet.');
        else embed.setDescription(configs.map(c => {
          const guild = client.guilds.cache.get(c.guildId);
          return `${c.status === 'OPEN' ? '🟢' : '🔴'} **${c.clubName || guild?.name || c.guildId}** — ${c.status || 'CLOSED'}${c.robloxGame ? ` • [Join](${c.robloxGame})` : ''}`;
        }).join('\n'));
        await interaction.reply({ embeds: [embed], ephemeral: true });
        return;
      }
    }

    if (interaction.isButton()) {
      const parts = interaction.customId.split(':');
      const config = configured(interaction.guildId);

      if (interaction.customId.startsWith('dash:')) {
        if (!config || !hasStaffAccess(interaction.member, config)) {
          await interaction.reply({ content: 'Staff permission required.', ephemeral: true });
          return;
        }
        const action = parts[1];
        if (action === 'open') {
          await interaction.deferReply({ ephemeral: true });
          await openClub(interaction.guild, config, { actor: interaction.user.id });
          await interaction.editReply('🟢 Club opened.');
        } else if (action === 'close') {
          await interaction.deferReply({ ephemeral: true });
          await closeClub(interaction.guild, config, { actor: interaction.user.id });
          await interaction.editReply('🔴 Club closed.');
        } else if (action === 'events') {
          const events = listGuildEvents(interaction.guildId, { upcomingOnly: true }).filter(e => e.status !== 'CANCELLED').slice(0, 10);
          await interaction.reply({
            content: events.length ? events.map(e => `#${e.id} **${e.title}** — ${e.startAt ? `<t:${Math.floor(e.startAt / 1000)}:R>` : (e.whenText || 'time TBD')}`).join('\n') : 'No upcoming events.',
            ephemeral: true
          });
        } else if (action === 'staff' || action === 'clocked') {
          const active = listAllShifts().filter(s => s.guildId === interaction.guildId && ['CLOCKED_IN', 'BREAK'].includes(s.status));
          const lines = active.map(s => {
            const p = getStaffProfile(interaction.guildId, s.userId);
            return `• <@${s.userId}> — ${s.status === 'BREAK' ? '☕ Break' : '🟢 Working'} — ${p?.robloxUsername || 'No Roblox'} — ${formatDuration(activeShiftWorkedMs(s))}`;
          });
          await interaction.reply({ content: lines.length ? lines.join('\n') : 'Nobody is clocked in right now.', ephemeral: true });
        } else if (action === 'applications') {
          const pending = listApplications(interaction.guildId).filter(a => ['PENDING', 'INTERVIEW'].includes(a.status)).slice(0, 15);
          await interaction.reply({
            content: pending.length ? pending.map(a => {
              const type = getApplicationType(a.typeId);
              return `• **#${a.id} ${type?.name || 'Application'}** — <@${a.userId}> — ${a.status}`;
            }).join('\n') : 'No pending applications.',
            ephemeral: true
          });
        } else if (action === 'levels') {
          const board = listGuildLevels(interaction.guildId).slice(0, 10);
          await interaction.reply({ content: board.length ? board.map((d, i) => `${i + 1}. <@${d.userId}> — Level ${levelFromXp(d.xp || 0)} • ${d.xp || 0} XP`).join('\n') : 'No level activity yet.', ephemeral: true });
        } else if (action === 'status') {
          await interaction.reply({ content: config.status === 'OPEN' ? '🟢 Club is OPEN.' : '🔴 Club is CLOSED.', ephemeral: true });
        } else {
          await interaction.reply({
            content: 'Main commands: `/event flyer`, `/application`, `/clock-panel`, `/staff register`, `/welcome`, `/leave`, `/levels`, `/logs`, `/rolepanel`, `/daily`, `/club open`, `/announce`, `/ticket-panel`, `/network`.',
            ephemeral: true
          });
        }
        return;
      }

      if (interaction.customId === 'ticket:create') {
        if (!config) {
          await interaction.reply({ content: 'This server has not been configured yet.', ephemeral: true });
          return;
        }
        const id = nextId('ticket');
        const overwrites = [
          { id: interaction.guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
          { id: interaction.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory] }
        ];
        if (config.staffRoleId) overwrites.push({ id: config.staffRoleId, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory] });
        const channel = await interaction.guild.channels.create({
          name: `ticket-${id}-${safeName(interaction.user.username)}`,
          type: ChannelType.GuildText,
          parent: interaction.channel?.parentId || null,
          permissionOverwrites: overwrites
        });
        saveTicket({ id, guildId: interaction.guildId, userId: interaction.user.id, channelId: channel.id, createdAt: Date.now(), status: 'OPEN' });
        const closeRow = new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId(`ticket:close:${id}`).setLabel('Close Ticket').setEmoji('🔒').setStyle(ButtonStyle.Danger)
        );
        await channel.send({
          content: `${interaction.user}${config.staffRoleId ? ` ${mentionRole(config.staffRoleId)}` : ''}`,
          embeds: [clubEmbed(config, `🎟️ Ticket #${id}`, 'Tell staff what you need help with. Someone will be with you soon.')],
          components: [closeRow],
          allowedMentions: config.staffRoleId ? { users: [interaction.user.id], roles: [config.staffRoleId] } : { users: [interaction.user.id] }
        });
        await interaction.reply({ content: `Your ticket is ready: ${channel}`, ephemeral: true });
        return;
      }

      if (parts[0] === 'ticket' && parts[1] === 'close') {
        const id = parts[2];
        if (!config) return;
        if (!hasStaffAccess(interaction.member, config) && !interaction.channel?.permissionOverwrites?.cache?.has(interaction.user.id)) {
          await interaction.reply({ content: 'You cannot close this ticket.', ephemeral: true });
          return;
        }
        await interaction.reply({ content: '🔒 Ticket closed. This channel will be deleted in 5 seconds.' });
        updateTicket(id, { status: 'CLOSED', closedAt: Date.now(), closedBy: interaction.user.id });
        setTimeout(() => interaction.channel?.delete().catch(() => {}), 5000);
        return;
      }

      if (parts[0] === 'event') {
        const action = parts[1];
        const event = getEvent(parts[2]);
        if (!event || event.guildId !== interaction.guildId) {
          await interaction.reply({ content: 'That event no longer exists.', ephemeral: true });
          return;
        }
        if (!config || !hasStaffAccess(interaction.member, config)) {
          await interaction.reply({ content: 'Staff permission required.', ephemeral: true });
          return;
        }
        if (action === 'confirm') {
          if (event.status !== 'PENDING') {
            await interaction.reply({ content: `This event is already ${event.status}.`, ephemeral: true });
            return;
          }
          await interaction.deferReply({ ephemeral: true });
          const posted = await postEvent(event, interaction.guild, config);
          await sendLog(interaction.guild, config, 'general', `🎉 Event #${posted.id} "${posted.title}" posted by <@${interaction.user.id}>.`);
          await interaction.editReply(`✅ Event posted in <#${posted.channelId}>${posted.pingRoleId ? ` and ${mentionRole(posted.pingRoleId)} was pinged` : ''}.`);
          return;
        }
        if (action === 'cancel') {
          updateEvent(event.id, { status: 'CANCELLED', cancelledAt: Date.now(), cancelledBy: interaction.user.id });
          await interaction.update({ content: 'Event cancelled.', embeds: [], components: [] });
          return;
        }
        if (action === 'edit') {
          const modal = new ModalBuilder().setCustomId(`eventedit:${event.id}`).setTitle(`Edit Event #${event.id}`);
          const values = [
            ['name', 'Event name', event.title || '', true],
            ['when', 'Date & time', event.whenText || '', false],
            ['theme', 'Theme / dress code', event.theme || '', false],
            ['location', 'Location / game', event.location || '', false],
            ['host', 'Host / presented by', event.host || '', false]
          ];
          for (const [id, label, value, required] of values) {
            const input = new TextInputBuilder().setCustomId(id).setLabel(label).setStyle(TextInputStyle.Short).setRequired(required).setValue(truncate(value, 4000));
            modal.addComponents(new ActionRowBuilder().addComponents(input));
          }
          await interaction.showModal(modal);
          return;
        }
      }

      if (parts[0] === 'rsvp') {
        const choice = parts[1];
        const event = getEvent(parts[2]);
        if (!event || event.status !== 'POSTED') {
          await interaction.reply({ content: 'This event is no longer accepting RSVPs.', ephemeral: true });
          return;
        }
        const rsvp = event.rsvp || { going: [], maybe: [], no: [] };
        for (const key of ['going', 'maybe', 'no']) rsvp[key] = (rsvp[key] || []).filter(uid => uid !== interaction.user.id);
        rsvp[choice].push(interaction.user.id);
        updateEvent(event.id, { rsvp });
        const label = choice === 'going' ? 'Going ✅' : choice === 'maybe' ? 'Maybe 🤔' : 'Not going ❌';
        await interaction.reply({ content: `${label}\nCurrent RSVPs: **${rsvp.going.length} going**, **${rsvp.maybe.length} maybe**.`, ephemeral: true });
        return;
      }

      if (parts[0] === 'checkin') {
        const event = getEvent(parts[1]);
        if (!event || event.status !== 'POSTED') {
          await interaction.reply({ content: 'This event is not active.', ephemeral: true });
          return;
        }
        const checkins = event.checkins || [];
        const first = !checkins.includes(interaction.user.id);
        if (first) checkins.push(interaction.user.id);
        updateEvent(event.id, { checkins });
        if (first) await addXp(interaction.guild, interaction.user.id, 50);
        await interaction.reply({ content: `📍 Checked in! Attendance is now **${checkins.length}**.${first && configured(interaction.guildId)?.levels?.enabled ? ' You also earned **50 XP**.' : ''}`, ephemeral: true });
        return;
      }

      if (parts[0] === 'clock') {
        if (!config || !hasStaffAccess(interaction.member, config)) {
          await interaction.reply({ content: 'You need the configured staff role to use the clock-in panel.', ephemeral: true });
          return;
        }
        const profile = getStaffProfile(interaction.guildId, interaction.user.id);
        if (!profile?.robloxUsername) {
          await interaction.reply({ content: 'Register your Roblox account first with `/staff register`.', ephemeral: true });
          return;
        }
        const action = parts[1];
        let shift = getActiveShift(interaction.guildId, interaction.user.id);
        if (action === 'in') {
          if (shift) {
            await interaction.reply({ content: `You are already ${shift.status === 'BREAK' ? 'on break' : 'clocked in'}.`, ephemeral: true });
            return;
          }
          const id = nextId('shift');
          shift = saveShift({
            id, guildId: interaction.guildId, userId: interaction.user.id,
            robloxUsername: profile.robloxUsername, robloxId: profile.robloxId || null,
            rankRoleId: profile.rankRoleId || config.staffRoleId || null,
            startedAt: Date.now(), totalBreakMs: 0, status: 'CLOCKED_IN'
          });
          await staffLog(interaction.guild, config, `🟢 ${interaction.user} clocked in as **${profile.robloxUsername}**${shift.rankRoleId ? ` • ${mentionRole(shift.rankRoleId)}` : ''}.`);
          await interaction.reply({ content: `🟢 **Clocked in!**\nRoblox: **${profile.robloxUsername}**\nStarted: <t:${Math.floor(shift.startedAt / 1000)}:T>`, ephemeral: true });
          return;
        }
        if (action === 'break') {
          if (!shift || shift.status !== 'CLOCKED_IN') {
            await interaction.reply({ content: 'You need to be clocked in before taking a break.', ephemeral: true });
            return;
          }
          updateShift(shift.id, { status: 'BREAK', breakStartedAt: Date.now() });
          await staffLog(interaction.guild, config, `☕ ${interaction.user} started a break.`);
          await interaction.reply({ content: '☕ Break started.', ephemeral: true });
          return;
        }
        if (action === 'resume') {
          if (!shift || shift.status !== 'BREAK') {
            await interaction.reply({ content: 'You are not currently on break.', ephemeral: true });
            return;
          }
          const now = Date.now();
          const totalBreakMs = (shift.totalBreakMs || 0) + Math.max(0, now - (shift.breakStartedAt || now));
          updateShift(shift.id, { status: 'CLOCKED_IN', totalBreakMs, breakStartedAt: null });
          await staffLog(interaction.guild, config, `▶️ ${interaction.user} returned from break.`);
          await interaction.reply({ content: '▶️ Welcome back — you are clocked in again.', ephemeral: true });
          return;
        }
        if (action === 'out') {
          if (!shift) {
            await interaction.reply({ content: 'You are not clocked in.', ephemeral: true });
            return;
          }
          const modal = new ModalBuilder().setCustomId(`clockout:${shift.id}`).setTitle('Clock Out');
          const notes = new TextInputBuilder().setCustomId('notes').setLabel('Shift notes (optional)').setPlaceholder('What did you do during this shift?').setStyle(TextInputStyle.Paragraph).setRequired(false).setMaxLength(1000);
          modal.addComponents(new ActionRowBuilder().addComponents(notes));
          await interaction.showModal(modal);
          return;
        }
        if (action === 'hours') {
          const total = totalWorkedMs(interaction.guildId, interaction.user.id);
          const active = shift ? activeShiftWorkedMs(shift) : 0;
          await interaction.reply({ content: `⏱️ **Your Hours**\nCompleted: **${formatDuration(total)}**${shift ? `\nCurrent shift: **${formatDuration(active)}**` : ''}`, ephemeral: true });
          return;
        }
      }

      if (parts[0] === 'apply') {
        if (!config) {
          await interaction.reply({ content: 'This server has not been configured yet.', ephemeral: true });
          return;
        }
        const type = getApplicationType(parts[1]);
        if (!type || type.guildId !== interaction.guildId) {
          await interaction.reply({ content: 'That application no longer exists.', ephemeral: true });
          return;
        }
        await startApplicationFlow(interaction, type, config);
        return;
      }

      if (parts[0] === 'appreview') {
        const action = parts[1];
        const application = getApplication(parts[2]);
        if (!application || application.guildId !== interaction.guildId) {
          await interaction.reply({ content: 'Application not found.', ephemeral: true });
          return;
        }
        const type = getApplicationType(application.typeId);
        if (!config || !hasApplicationReviewAccess(interaction.member, type, config)) {
          await interaction.reply({ content: 'You do not have permission to review this application.', ephemeral: true });
          return;
        }

        if (action === 'view') {
          await interaction.reply({ embeds: applicationAnswerEmbeds(application, type, config), ephemeral: true });
          return;
        }
        if (action === 'accept') {
          if (type?.acceptRoleId) {
            const member = await interaction.guild.members.fetch(application.userId).catch(() => null);
            const role = interaction.guild.roles.cache.get(type.acceptRoleId);
            if (member && role?.editable) await member.roles.add(role).catch(() => {});
            if (member && (type.acceptRoleId === config.staffRoleId || member.roles.cache.has(config.staffRoleId))) {
              upsertStaffProfile(interaction.guildId, member.id, { rankRoleId: type.acceptRoleId, acceptedFromApplicationId: application.id });
            }
          }
          updateApplication(application.id, { status: 'ACCEPTED', reviewedAt: Date.now(), reviewedBy: interaction.user.id });
          const user = await client.users.fetch(application.userId).catch(() => null);
          await user?.send(`✅ Your **${type?.name || 'application'}** in **${interaction.guild.name}** was **accepted**!${type?.acceptRoleId ? '\nYour accepted role has been added.' : ''}`).catch(() => {});
          await sendLog(interaction.guild, config, 'applications', `✅ Application #${application.id} accepted by <@${interaction.user.id}>.`);
          await interaction.reply({ content: `✅ Accepted application #${application.id}.`, ephemeral: true });
          return;
        }
        if (action === 'deny') {
          const modal = new ModalBuilder().setCustomId(`appdeny:${application.id}`).setTitle(`Deny Application #${application.id}`);
          const reason = new TextInputBuilder().setCustomId('reason').setLabel('Reason (optional)').setStyle(TextInputStyle.Paragraph).setRequired(false).setMaxLength(1000);
          modal.addComponents(new ActionRowBuilder().addComponents(reason));
          await interaction.showModal(modal);
          return;
        }
        if (action === 'pending') {
          updateApplication(application.id, { status: 'PENDING', reviewedBy: interaction.user.id });
          await interaction.reply({ content: `⏳ Application #${application.id} marked pending.`, ephemeral: true });
          return;
        }
        if (action === 'interview') {
          const overwrites = [
            { id: interaction.guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
            { id: application.userId, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory] }
          ];
          if (type?.reviewRoleId) overwrites.push({ id: type.reviewRoleId, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory] });
          const channel = await interaction.guild.channels.create({
            name: `interview-${application.id}`,
            type: ChannelType.GuildText,
            parent: interaction.channel?.parentId || null,
            permissionOverwrites: overwrites
          });
          updateApplication(application.id, { status: 'INTERVIEW', interviewChannelId: channel.id, reviewedBy: interaction.user.id });
          await channel.send({ content: `<@${application.userId}>${type?.reviewRoleId ? ` ${mentionRole(type.reviewRoleId)}` : ''}`, embeds: [clubEmbed(config, `🎤 Interview — ${type?.name || 'Application'} #${application.id}`, 'This is a private interview channel. Staff can continue the application process here.')], allowedMentions: { users: [application.userId], roles: type?.reviewRoleId ? [type.reviewRoleId] : [] } });
          const user = await client.users.fetch(application.userId).catch(() => null);
          await user?.send(`🎤 Your **${type?.name || 'application'}** in **${interaction.guild.name}** moved to an interview. Check the private interview channel in the server.`).catch(() => {});
          await sendLog(interaction.guild, config, 'applications', `🎤 Application #${application.id} moved to interview by <@${interaction.user.id}>.`);
          await interaction.reply({ content: `🎤 Interview channel created: ${channel}`, ephemeral: true });
          return;
        }
      }
    }

    if (interaction.isStringSelectMenu() && interaction.customId.startsWith('rolepanel:')) {
      const [, panelId, chunkText] = interaction.customId.split(':');
      const panel = getRolePanel(panelId);
      if (!panel || panel.guildId !== interaction.guildId) {
        await interaction.reply({ content: 'This role panel no longer exists.', ephemeral: true });
        return;
      }
      const chunkIndex = Number(chunkText);
      const allItems = (panel.roles || []).filter(item => interaction.guild.roles.cache.has(item.roleId));
      const chunk = allItems.slice(chunkIndex * 25, chunkIndex * 25 + 25);
      const selected = new Set(interaction.values);
      const member = await interaction.guild.members.fetch(interaction.user.id);

      const removeIds = panel.singleChoice
        ? allItems.map(i => i.roleId).filter(id => !selected.has(id))
        : chunk.map(i => i.roleId).filter(id => !selected.has(id));
      const addIds = [...selected];

      for (const roleId of removeIds) {
        const role = interaction.guild.roles.cache.get(roleId);
        if (role?.editable && member.roles.cache.has(roleId)) await member.roles.remove(role).catch(() => {});
      }
      for (const roleId of addIds) {
        const role = interaction.guild.roles.cache.get(roleId);
        if (role?.editable && !member.roles.cache.has(roleId)) await member.roles.add(role).catch(() => {});
      }
      await interaction.reply({ content: `✅ Updated your roles from **${panel.name}**.`, ephemeral: true });
      return;
    }

    if (interaction.isModalSubmit()) {
      if (interaction.customId.startsWith('eventedit:')) {
        const id = interaction.customId.split(':')[1];
        const event = getEvent(id);
        const config = configured(interaction.guildId);
        if (!event || !config || !hasStaffAccess(interaction.member, config)) {
          await interaction.reply({ content: 'Unable to edit this event.', ephemeral: true });
          return;
        }
        const whenText = interaction.fields.getTextInputValue('when').trim() || null;
        const updated = updateEvent(id, {
          title: interaction.fields.getTextInputValue('name').trim(),
          whenText,
          startAt: parseWhenToMillis(whenText, config.timezone),
          theme: interaction.fields.getTextInputValue('theme').trim() || null,
          location: interaction.fields.getTextInputValue('location').trim() || null,
          host: interaction.fields.getTextInputValue('host').trim() || null
        });
        await interaction.reply({ ...reviewPayload(updated, config), ephemeral: true });
        return;
      }

      if (interaction.customId.startsWith('appdeny:')) {
        const id = interaction.customId.split(':')[1];
        const application = getApplication(id);
        const config = configured(interaction.guildId);
        const type = application ? getApplicationType(application.typeId) : null;
        if (!application || !config || !hasApplicationReviewAccess(interaction.member, type, config)) {
          await interaction.reply({ content: 'Unable to deny this application.', ephemeral: true });
          return;
        }
        const reason = interaction.fields.getTextInputValue('reason').trim() || 'No reason provided.';
        updateApplication(application.id, { status: 'DENIED', denialReason: reason, reviewedAt: Date.now(), reviewedBy: interaction.user.id });
        const user = await client.users.fetch(application.userId).catch(() => null);
        if (user) await user.send(`❌ Your **${type?.name || 'application'}** in **${interaction.guild.name}** was denied.\n**Reason:** ${reason}`).catch(() => {});
        await sendLog(interaction.guild, config, 'applications', `❌ Application #${application.id} denied by <@${interaction.user.id}>. Reason: ${truncate(reason, 500)}`);
        await interaction.reply({ content: `❌ Denied application #${application.id}.`, ephemeral: true });
        return;
      }

      if (interaction.customId.startsWith('clockout:')) {
        const id = interaction.customId.split(':')[1];
        const shift = getShift(id);
        const config = configured(interaction.guildId);
        if (!shift || shift.guildId !== interaction.guildId || shift.userId !== interaction.user.id || !['CLOCKED_IN', 'BREAK'].includes(shift.status)) {
          await interaction.reply({ content: 'That shift is no longer active.', ephemeral: true });
          return;
        }
        const now = Date.now();
        let totalBreakMs = shift.totalBreakMs || 0;
        if (shift.status === 'BREAK' && shift.breakStartedAt) totalBreakMs += Math.max(0, now - shift.breakStartedAt);
        const workedMs = Math.max(0, now - shift.startedAt - totalBreakMs);
        const notes = interaction.fields.getTextInputValue('notes').trim() || null;
        updateShift(shift.id, {
          status: 'CLOCKED_OUT',
          endedAt: now,
          totalBreakMs,
          breakStartedAt: null,
          workedMs,
          notes
        });
        await staffLog(interaction.guild, config, `🔴 ${interaction.user} clocked out after **${formatDuration(workedMs)}**${notes ? ` • Notes: ${truncate(notes, 500)}` : ''}.`);
        await interaction.reply({ content: `🔴 **Clocked out!**\nShift length: **${formatDuration(workedMs)}**\nBreak time: **${formatDuration(totalBreakMs)}**`, ephemeral: true });
        return;
      }
    }
  } catch (error) {
    console.error(error);
    const message = error?.code === 50013
      ? 'I am missing a Discord permission or my bot role is too low.'
      : `Something went wrong: ${error.message || 'Unknown error'}`;
    if (interaction.deferred || interaction.replied) {
      await interaction.followUp({ content: message, ephemeral: true }).catch(() => {});
    } else {
      await interaction.reply({ content: message, ephemeral: true }).catch(() => {});
    }
  }
});

async function reminderSweep() {
  const now = Date.now();
  const thresholds = [
    { key: '24h', max: 24 * 60 * 60 * 1000, min: 60 * 60 * 1000, text: '24 hours' },
    { key: '1h', max: 60 * 60 * 1000, min: 15 * 60 * 1000, text: '1 hour' },
    { key: '15m', max: 15 * 60 * 1000, min: 0, text: '15 minutes' }
  ];
  for (const event of listAllEvents()) {
    if (event.status !== 'POSTED' || !event.startAt || event.startAt <= now) continue;
    const guild = client.guilds.cache.get(event.guildId);
    if (!guild) continue;
    const config = configured(event.guildId);
    const channel = guild.channels.cache.get(event.channelId);
    if (!config || !channel?.isTextBased()) continue;
    const remaining = event.startAt - now;
    const sent = new Set(event.remindersSent || []);
    const threshold = thresholds.find(t => remaining <= t.max && remaining > t.min && !sent.has(t.key));
    if (!threshold) continue;
    const roleId = event.pingRoleId || config.eventRoleId;
    await channel.send({
      content: `${roleId ? `${mentionRole(roleId)} ` : ''}⏰ **${event.title} starts in ${threshold.text}!**\n<t:${Math.floor(event.startAt / 1000)}:F>`,
      allowedMentions: roleId ? { roles: [roleId] } : { parse: [] }
    }).catch(() => {});
    sent.add(threshold.key);
    updateEvent(event.id, { remindersSent: [...sent] });
  }
}

async function dailySweep() {
  for (const item of listDailyMessages()) {
    if (!item.enabled) continue;
    const now = DateTime.now().setZone(item.timezone || 'America/New_York');
    if (!now.isValid || now.toFormat('HH:mm') !== item.time) continue;
    const today = now.toFormat('yyyy-LL-dd');
    if (item.lastSentDate === today) continue;
    await sendDailyMessage(item).catch(error => console.error(`Daily message #${item.id} failed:`, error.message));
  }
}

async function voiceXpSweep() {
  for (const guild of client.guilds.cache.values()) {
    const config = configured(guild.id);
    if (!config?.levels?.enabled) continue;
    const seen = new Set();
    for (const channel of guild.channels.cache.values()) {
      if (!channel.isVoiceBased?.()) continue;
      for (const member of channel.members.values()) {
        if (member.user.bot || seen.has(member.id)) continue;
        seen.add(member.id);
        await addXp(guild, member.id, 20, { voiceMinutes: 5 }).catch(() => {});
      }
    }
  }
}

async function autoClockOutSweep() {
  const now = Date.now();
  for (const shift of listAllShifts()) {
    if (!['CLOCKED_IN', 'BREAK'].includes(shift.status)) continue;
    const guild = client.guilds.cache.get(shift.guildId);
    if (!guild) continue;
    const config = configured(shift.guildId);
    const hours = Number(config?.staff?.autoClockOutHours || 12);
    if (now - shift.startedAt < hours * 60 * 60 * 1000) continue;
    let totalBreakMs = shift.totalBreakMs || 0;
    if (shift.status === 'BREAK' && shift.breakStartedAt) totalBreakMs += Math.max(0, now - shift.breakStartedAt);
    const workedMs = Math.max(0, now - shift.startedAt - totalBreakMs);
    updateShift(shift.id, {
      status: 'CLOCKED_OUT', endedAt: now, totalBreakMs, breakStartedAt: null,
      workedMs, notes: shift.notes || `Automatically clocked out after ${hours} hours.`
    });
    if (config) await staffLog(guild, config, `⚠️ <@${shift.userId}> was automatically clocked out after ${hours} hours. Worked: **${formatDuration(workedMs)}**.`);
  }
}

setInterval(() => reminderSweep().catch(console.error), 60_000);
setInterval(() => dailySweep().catch(console.error), 30_000);
setInterval(() => voiceXpSweep().catch(console.error), 5 * 60_000);
setInterval(() => autoClockOutSweep().catch(console.error), 5 * 60_000);

client.login(token);
