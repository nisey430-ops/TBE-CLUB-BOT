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
  PermissionFlagsBits,
  PermissionsBitField,
  TextInputBuilder,
  TextInputStyle
} from 'discord.js';

import {
  getEvent,
  getGuildConfig,
  listAllEvents,
  listGuildConfigs,
  listGuildEvents,
  nextId,
  saveEvent,
  saveTicket,
  updateEvent,
  updateTicket,
  upsertGuildConfig
} from './storage.js';

import { parseFlyerText, parseWhenToMillis, readFlyer } from './flyer.js';
import {
  clubEmbed,
  colorInt,
  dashboardRows,
  eventPublicRows,
  eventReviewRows,
  ticketPanelRow
} from './ui.js';

const token = process.env.DISCORD_TOKEN;
if (!token) {
  console.error('Missing DISCORD_TOKEN in .env');
  process.exit(1);
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages
  ]
});

function configured(guildId) {
  return getGuildConfig(guildId);
}

function mentionRole(id) {
  return id ? `<@&${id}>` : '';
}

function hasStaffAccess(member, config) {
  if (!member) return false;
  if (member.permissions.has(PermissionFlagsBits.Administrator) ||
      member.permissions.has(PermissionFlagsBits.ManageGuild)) return true;
  return Boolean(config?.staffRoleId && member.roles.cache.has(config.staffRoleId));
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

  if (event.flyerUrl) embed.setImage(event.flyerUrl);

  if (review) {
    embed.setDescription(
      'Review what the flyer reader found. **Confirm & Post** will publish it and ping the event role. Use **Edit** if anything was read wrong.'
    );
    if (event.rawText) {
      const sample = event.rawText.slice(0, 800);
      embed.addFields({ name: '🔎 OCR sample', value: `\`\`\`\n${sample || 'No readable text'}\n\`\`\`` });
    }
  } else {
    const lines = [];
    if (config?.robloxGame) lines.push(`🎮 [Join the club](${config.robloxGame})`);
    lines.push('Use the buttons below to RSVP.');
    embed.setDescription(lines.join('\n\n'));
  }

  embed.setFooter({ text: config?.clubName || 'Club Network' });
  return embed;
}

async function logToGuild(guild, config, text) {
  if (!config?.logsChannelId) return;
  const ch = guild.channels.cache.get(config.logsChannelId);
  if (ch?.isTextBased()) {
    await ch.send({ content: text }).catch(() => {});
  }
}

async function setStatusChannel(guild, config, status) {
  if (!config?.statusChannelId) return;
  const ch = guild.channels.cache.get(config.statusChannelId);
  if (!ch || ch.type !== ChannelType.GuildText) return;
  const target = status === 'OPEN' ? '🟢・club-open' : '🔴・club-closed';
  if (ch.name !== target) await ch.setName(target).catch(() => {});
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

  const ch = guild.channels.cache.get(updated.clubChannelId);
  if (ch?.isTextBased()) await ch.send({ embeds: [embed] });
  await logToGuild(guild, updated, `🟢 Club opened by <@${actor}>.`);
  return updated;
}

async function closeClub(guild, config, { message, actor }) {
  const updated = upsertGuildConfig(guild.id, { status: 'CLOSED', closedAt: Date.now() });
  await setStatusChannel(guild, updated, 'CLOSED');

  const embed = clubEmbed(updated, `🔴 ${updated.clubName || guild.name} IS NOW CLOSED`, message || 'Thanks for coming out. See y’all next time 🖤');
  const ch = guild.channels.cache.get(updated.clubChannelId);
  if (ch?.isTextBased()) await ch.send({ embeds: [embed] });
  await logToGuild(guild, updated, `🔴 Club closed by <@${actor}>.`);
  return updated;
}

async function postEvent(event, guild, config) {
  const channel = guild.channels.cache.get(event.channelId || config.eventsChannelId);
  if (!channel?.isTextBased()) throw new Error('Events channel is missing or invalid.');

  const roleId = event.pingRoleId || config.eventRoleId || null;
  const content = roleId ? `${mentionRole(roleId)} 🎉 **NEW EVENT!**` : '🎉 **NEW EVENT!**';

  const sent = await channel.send({
    content,
    embeds: [buildEventEmbed(event, config, false)],
    components: eventPublicRows(event.id),
    allowedMentions: roleId ? { roles: [roleId] } : { parse: [] }
  });

  return updateEvent(event.id, {
    status: 'POSTED',
    postedAt: Date.now(),
    messageId: sent.id,
    channelId: sent.channelId,
    remindersSent: event.remindersSent || [],
    rsvp: event.rsvp || { going: [], maybe: [], no: [] },
    checkins: event.checkins || []
  });
}

function reviewPayload(event, config) {
  return {
    embeds: [buildEventEmbed(event, config, true)],
    components: eventReviewRows(event.id)
  };
}

function safeName(value, fallback = 'ticket') {
  return (value || fallback)
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 70) || fallback;
}

client.once('ready', () => {
  console.log(`Logged in as ${client.user.tag}`);
  client.user.setActivity('the club network');
});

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
        const events = listGuildEvents(interaction.guildId, { upcomingOnly: true });
        const embed = clubEmbed(config, '👑 CLUB NETWORK CONTROL PANEL')
          .addFields(
            { name: 'Club', value: config.clubName || interaction.guild.name, inline: true },
            { name: 'Status', value: config.status === 'OPEN' ? '🟢 OPEN' : '🔴 CLOSED', inline: true },
            { name: 'Upcoming Events', value: String(events.filter(e => e.status === 'POSTED' || e.status === 'PENDING').length), inline: true }
          )
          .setDescription('Use the buttons below for the most common club controls.');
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
          await closeClub(interaction.guild, config, {
            message: interaction.options.getString('message'),
            actor: interaction.user.id
          });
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
          } catch (err) {
            parsed = {
              title: 'Untitled Event',
              date: null,
              time: null,
              whenText: null,
              startAt: null,
              theme: null,
              location: null,
              host: null,
              rawText: `OCR error: ${err.message}`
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
          const id = nextId('event');
          const flyer = interaction.options.getAttachment('flyer');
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
          const events = listGuildEvents(interaction.guildId, { upcomingOnly: true })
            .filter(e => e.status !== 'CANCELLED')
            .slice(0, 10);

          const embed = clubEmbed(config, '🎉 Upcoming Events');
          if (!events.length) {
            embed.setDescription('No upcoming events saved yet.');
          } else {
            embed.setDescription(events.map(e => {
              const when = e.startAt ? `<t:${Math.floor(e.startAt / 1000)}:F>` : (e.whenText || 'Time not detected');
              return `**#${e.id} — ${e.title}**\n${when} • ${e.status}`;
            }).join('\n\n'));
          }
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
        await logToGuild(interaction.guild, config, `📢 Announcement posted by <@${interaction.user.id}> in <#${channel.id}>.`);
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

        const user = interaction.options.getUser('member');
        const member = await interaction.guild.members.fetch(user.id);
        const role = interaction.options.getRole('role') ||
          (config.staffRoleId ? interaction.guild.roles.cache.get(config.staffRoleId) : null);

        if (!role) {
          await interaction.reply({ content: 'No role selected and no default staff role is configured.', ephemeral: true });
          return;
        }

        if (sub === 'add') {
          await member.roles.add(role);
          await logToGuild(interaction.guild, config, `👑 <@${interaction.user.id}> added ${role} to ${member}.`);
          await interaction.reply({ content: `Added ${role} to ${member}.`, ephemeral: true });
        } else {
          await member.roles.remove(role);
          await logToGuild(interaction.guild, config, `👑 <@${interaction.user.id}> removed ${role} from ${member}.`);
          await interaction.reply({ content: `Removed ${role} from ${member}.`, ephemeral: true });
        }
        return;
      }

      if (commandName === 'network') {
        const configs = listGuildConfigs()
          .filter(c => client.guilds.cache.has(c.guildId))
          .slice(0, 25);

        const current = configured(interaction.guildId) || { themeColor: '#00D9D9', clubName: 'Club Network' };
        const embed = clubEmbed(current, '🌐 CLUB NETWORK');
        if (!configs.length) {
          embed.setDescription('No configured club servers yet.');
        } else {
          embed.setDescription(configs.map(c => {
            const guild = client.guilds.cache.get(c.guildId);
            return `${c.status === 'OPEN' ? '🟢' : '🔴'} **${c.clubName || guild?.name || c.guildId}** — ${c.status || 'CLOSED'}${c.robloxGame ? ` • [Join](${c.robloxGame})` : ''}`;
          }).join('\n'));
        }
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
            content: events.length
              ? events.map(e => `#${e.id} **${e.title}** — ${e.startAt ? `<t:${Math.floor(e.startAt/1000)}:R>` : (e.whenText || 'time TBD')}`).join('\n')
              : 'No upcoming events.',
            ephemeral: true
          });
        } else if (action === 'staff') {
          const role = config.staffRoleId ? interaction.guild.roles.cache.get(config.staffRoleId) : null;
          await interaction.reply({
            content: role ? ([...role.members.values()].map(m => `${m}`).join('\n') || 'No staff members found.') : 'No staff role configured.',
            ephemeral: true
          });
        } else if (action === 'status') {
          await interaction.reply({ content: config.status === 'OPEN' ? '🟢 Club is OPEN.' : '🔴 Club is CLOSED.', ephemeral: true });
        } else {
          await interaction.reply({
            content: 'Main commands: `/event flyer`, `/event manual`, `/club open`, `/announce`, `/staff`, `/ticket-panel`, `/network`, `/setup`.',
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
        const parentId = interaction.channel?.parentId || null;
        const overwrites = [
          {
            id: interaction.guild.roles.everyone.id,
            deny: [PermissionFlagsBits.ViewChannel]
          },
          {
            id: interaction.user.id,
            allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory]
          }
        ];

        if (config.staffRoleId) {
          overwrites.push({
            id: config.staffRoleId,
            allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory]
          });
        }

        const channel = await interaction.guild.channels.create({
          name: `ticket-${id}-${safeName(interaction.user.username)}`,
          type: ChannelType.GuildText,
          parent: parentId,
          permissionOverwrites: overwrites
        });

        saveTicket({
          id,
          guildId: interaction.guildId,
          userId: interaction.user.id,
          channelId: channel.id,
          createdAt: Date.now(),
          status: 'OPEN'
        });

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
        const eventStaff = hasStaffAccess(interaction.member, config);
        const ticketOwner = interaction.channel?.permissionOverwrites?.cache?.has(interaction.user.id);
        if (!eventStaff && !ticketOwner) {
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
        const eventId = parts[2];
        const event = getEvent(eventId);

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
          await logToGuild(interaction.guild, config, `🎉 Event #${posted.id} "${posted.title}" posted by <@${interaction.user.id}>.`);
          await interaction.editReply(`✅ Event posted in <#${posted.channelId}>${posted.pingRoleId ? ` and ${mentionRole(posted.pingRoleId)} was pinged` : ''}.`);
          return;
        }

        if (action === 'cancel') {
          updateEvent(event.id, { status: 'CANCELLED', cancelledAt: Date.now(), cancelledBy: interaction.user.id });
          await interaction.update({ content: 'Event cancelled.', embeds: [], components: [] });
          return;
        }

        if (action === 'edit') {
          const modal = new ModalBuilder()
            .setCustomId(`eventedit:${event.id}`)
            .setTitle(`Edit Event #${event.id}`);

          const name = new TextInputBuilder()
            .setCustomId('name')
            .setLabel('Event name')
            .setStyle(TextInputStyle.Short)
            .setRequired(true)
            .setValue(String(event.title || '').slice(0, 4000));

          const when = new TextInputBuilder()
            .setCustomId('when')
            .setLabel('Date & time')
            .setPlaceholder('September 2 2026 10 PM')
            .setStyle(TextInputStyle.Short)
            .setRequired(false)
            .setValue(String(event.whenText || '').slice(0, 4000));

          const theme = new TextInputBuilder()
            .setCustomId('theme')
            .setLabel('Theme / dress code')
            .setStyle(TextInputStyle.Short)
            .setRequired(false)
            .setValue(String(event.theme || '').slice(0, 4000));

          const location = new TextInputBuilder()
            .setCustomId('location')
            .setLabel('Location / game')
            .setStyle(TextInputStyle.Short)
            .setRequired(false)
            .setValue(String(event.location || '').slice(0, 4000));

          const host = new TextInputBuilder()
            .setCustomId('host')
            .setLabel('Host / presented by')
            .setStyle(TextInputStyle.Short)
            .setRequired(false)
            .setValue(String(event.host || '').slice(0, 4000));

          modal.addComponents(
            new ActionRowBuilder().addComponents(name),
            new ActionRowBuilder().addComponents(when),
            new ActionRowBuilder().addComponents(theme),
            new ActionRowBuilder().addComponents(location),
            new ActionRowBuilder().addComponents(host)
          );
          await interaction.showModal(modal);
          return;
        }
      }

      if (parts[0] === 'rsvp') {
        const choice = parts[1];
        const id = parts[2];
        const event = getEvent(id);
        if (!event || event.status !== 'POSTED') {
          await interaction.reply({ content: 'This event is no longer accepting RSVPs.', ephemeral: true });
          return;
        }

        const rsvp = event.rsvp || { going: [], maybe: [], no: [] };
        for (const key of ['going', 'maybe', 'no']) {
          rsvp[key] = (rsvp[key] || []).filter(uid => uid !== interaction.user.id);
        }
        rsvp[choice].push(interaction.user.id);
        updateEvent(id, { rsvp });

        const label = choice === 'going' ? 'Going ✅' : choice === 'maybe' ? 'Maybe 🤔' : 'Not going ❌';
        await interaction.reply({
          content: `${label}\nCurrent RSVPs: **${rsvp.going.length} going**, **${rsvp.maybe.length} maybe**.`,
          ephemeral: true
        });
        return;
      }

      if (parts[0] === 'checkin') {
        const id = parts[1];
        const event = getEvent(id);
        if (!event || event.status !== 'POSTED') {
          await interaction.reply({ content: 'This event is not active.', ephemeral: true });
          return;
        }
        const checkins = event.checkins || [];
        if (!checkins.includes(interaction.user.id)) checkins.push(interaction.user.id);
        updateEvent(id, { checkins });
        await interaction.reply({ content: `📍 Checked in! Attendance is now **${checkins.length}**.`, ephemeral: true });
        return;
      }
    }

    if (interaction.isModalSubmit() && interaction.customId.startsWith('eventedit:')) {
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
    { key: '24h', ms: 24 * 60 * 60 * 1000, text: '24 hours' },
    { key: '1h', ms: 60 * 60 * 1000, text: '1 hour' },
    { key: '15m', ms: 15 * 60 * 1000, text: '15 minutes' }
  ];

  for (const event of listAllEvents()) {
    if (event.status !== 'POSTED' || !event.startAt || event.startAt <= now) continue;
    const guild = client.guilds.cache.get(event.guildId);
    if (!guild) continue;
    const config = configured(event.guildId);
    if (!config) continue;
    const channel = guild.channels.cache.get(event.channelId);
    if (!channel?.isTextBased()) continue;

    const remaining = event.startAt - now;
    const sent = new Set(event.remindersSent || []);

    for (const t of thresholds) {
      if (remaining <= t.ms && !sent.has(t.key)) {
        const roleId = event.pingRoleId || config.eventRoleId;
        await channel.send({
          content: `${roleId ? mentionRole(roleId) + ' ' : ''}⏰ **${event.title} starts in ${t.text}!**\n<t:${Math.floor(event.startAt / 1000)}:F>`,
          allowedMentions: roleId ? { roles: [roleId] } : { parse: [] }
        }).catch(() => {});
        sent.add(t.key);
      }
    }

    updateEvent(event.id, { remindersSent: [...sent] });
  }
}

setInterval(() => reminderSweep().catch(console.error), 60_000);

client.login(token);
