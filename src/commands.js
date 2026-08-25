import {
  ChannelType,
  PermissionFlagsBits,
  SlashCommandBuilder
} from 'discord.js';

export const commandBuilders = [
  new SlashCommandBuilder()
    .setName('setup')
    .setDescription('Configure this server for the club bot.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addStringOption(o => o.setName('club_name').setDescription('Club/server display name').setRequired(true))
    .addRoleOption(o => o.setName('event_role').setDescription('Role to ping for events'))
    .addRoleOption(o => o.setName('staff_role').setDescription('Main staff role allowed to use club controls'))
    .addChannelOption(o => o.setName('events_channel').setDescription('Where events are posted').addChannelTypes(ChannelType.GuildText))
    .addChannelOption(o => o.setName('club_channel').setDescription('Where open/close announcements are posted').addChannelTypes(ChannelType.GuildText))
    .addChannelOption(o => o.setName('logs_channel').setDescription('Where bot/staff logs are posted').addChannelTypes(ChannelType.GuildText))
    .addChannelOption(o => o.setName('status_channel').setDescription('Optional channel whose name changes OPEN/CLOSED').addChannelTypes(ChannelType.GuildText))
    .addStringOption(o => o.setName('roblox_game').setDescription('Roblox game URL'))
    .addStringOption(o => o.setName('theme_color').setDescription('Embed hex color, e.g. #00D9D9'))
    .addStringOption(o => o.setName('timezone').setDescription('IANA timezone, e.g. America/New_York')),

  new SlashCommandBuilder()
    .setName('dashboard')
    .setDescription('Open the club owner/staff control dashboard.'),

  new SlashCommandBuilder()
    .setName('club')
    .setDescription('Club open/close/status controls.')
    .addSubcommand(s => s.setName('open').setDescription('Open the club.')
      .addStringOption(o => o.setName('message').setDescription('Extra open message'))
      .addStringOption(o => o.setName('dj').setDescription('DJ name'))
      .addStringOption(o => o.setName('theme').setDescription('Tonight theme')))
    .addSubcommand(s => s.setName('close').setDescription('Close the club.')
      .addStringOption(o => o.setName('message').setDescription('Extra close message')))
    .addSubcommand(s => s.setName('status').setDescription('Show the current club status.')),

  new SlashCommandBuilder()
    .setName('event')
    .setDescription('Create and manage club events.')
    .addSubcommand(s => s.setName('flyer').setDescription('Read an event flyer and prepare the event post.')
      .addAttachmentOption(o => o.setName('flyer').setDescription('Event flyer image').setRequired(true))
      .addRoleOption(o => o.setName('ping_role').setDescription('Override the configured event ping role'))
      .addChannelOption(o => o.setName('channel').setDescription('Override the configured events channel').addChannelTypes(ChannelType.GuildText)))
    .addSubcommand(s => s.setName('manual').setDescription('Create an event without OCR.')
      .addStringOption(o => o.setName('name').setDescription('Event name').setRequired(true))
      .addStringOption(o => o.setName('when').setDescription('Example: September 2 2026 10 PM').setRequired(true))
      .addStringOption(o => o.setName('theme').setDescription('Theme / dress code'))
      .addStringOption(o => o.setName('location').setDescription('Where the event is'))
      .addStringOption(o => o.setName('host').setDescription('Host / presented by'))
      .addAttachmentOption(o => o.setName('flyer').setDescription('Optional event flyer'))
      .addRoleOption(o => o.setName('ping_role').setDescription('Override event role'))
      .addChannelOption(o => o.setName('channel').setDescription('Override events channel').addChannelTypes(ChannelType.GuildText)))
    .addSubcommand(s => s.setName('list').setDescription('Show upcoming events.')),

  new SlashCommandBuilder()
    .setName('announce')
    .setDescription('Post a styled announcement.')
    .addStringOption(o => o.setName('message').setDescription('Announcement text').setRequired(true))
    .addStringOption(o => o.setName('title').setDescription('Announcement title'))
    .addRoleOption(o => o.setName('ping_role').setDescription('Optional role to ping'))
    .addChannelOption(o => o.setName('channel').setDescription('Where to post').addChannelTypes(ChannelType.GuildText))
    .addAttachmentOption(o => o.setName('image').setDescription('Optional image')),

  new SlashCommandBuilder()
    .setName('ticket-panel')
    .setDescription('Post the button members use to create tickets.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addChannelOption(o => o.setName('channel').setDescription('Where to post the ticket panel').addChannelTypes(ChannelType.GuildText)),

  new SlashCommandBuilder()
    .setName('staff')
    .setDescription('Staff role tools.')
    .addSubcommand(s => s.setName('add').setDescription('Give a staff role to a member.')
      .addUserOption(o => o.setName('member').setDescription('Member').setRequired(true))
      .addRoleOption(o => o.setName('role').setDescription('Staff role; defaults to configured staff role')))
    .addSubcommand(s => s.setName('remove').setDescription('Remove a staff role from a member.')
      .addUserOption(o => o.setName('member').setDescription('Member').setRequired(true))
      .addRoleOption(o => o.setName('role').setDescription('Staff role; defaults to configured staff role')))
    .addSubcommand(s => s.setName('list').setDescription('List members with the configured staff role.')),

  new SlashCommandBuilder()
    .setName('network')
    .setDescription('Show all connected club servers the bot is currently in.')
];

export const commandJSON = commandBuilders.map(c => c.toJSON());
