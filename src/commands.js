import {
  ChannelType,
  PermissionFlagsBits,
  SlashCommandBuilder
} from 'discord.js';

const textChannel = option => option.addChannelTypes(ChannelType.GuildText);

export const commandBuilders = [
  new SlashCommandBuilder()
    .setName('setup')
    .setDescription('Configure this server for the club bot.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addStringOption(o => o.setName('club_name').setDescription('Club/server display name').setRequired(true))
    .addRoleOption(o => o.setName('event_role').setDescription('Role to ping for events'))
    .addRoleOption(o => o.setName('staff_role').setDescription('Main staff role allowed to use club controls'))
    .addChannelOption(o => textChannel(o.setName('events_channel').setDescription('Where events are posted')))
    .addChannelOption(o => textChannel(o.setName('club_channel').setDescription('Where open/close announcements are posted')))
    .addChannelOption(o => textChannel(o.setName('logs_channel').setDescription('General bot/staff log channel')))
    .addChannelOption(o => textChannel(o.setName('status_channel').setDescription('Optional OPEN/CLOSED channel')))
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
      .addChannelOption(o => textChannel(o.setName('channel').setDescription('Override the configured events channel'))))
    .addSubcommand(s => s.setName('manual').setDescription('Create an event without OCR.')
      .addStringOption(o => o.setName('name').setDescription('Event name').setRequired(true))
      .addStringOption(o => o.setName('when').setDescription('Example: September 2 2026 10 PM').setRequired(true))
      .addStringOption(o => o.setName('theme').setDescription('Theme / dress code'))
      .addStringOption(o => o.setName('location').setDescription('Where the event is'))
      .addStringOption(o => o.setName('host').setDescription('Host / presented by'))
      .addAttachmentOption(o => o.setName('flyer').setDescription('Optional event flyer/GIF'))
      .addRoleOption(o => o.setName('ping_role').setDescription('Override event role'))
      .addChannelOption(o => textChannel(o.setName('channel').setDescription('Override events channel'))))
    .addSubcommand(s => s.setName('list').setDescription('Show upcoming events.')),

  new SlashCommandBuilder()
    .setName('announce')
    .setDescription('Post a styled announcement.')
    .addStringOption(o => o.setName('message').setDescription('Announcement text').setRequired(true))
    .addStringOption(o => o.setName('title').setDescription('Announcement title'))
    .addRoleOption(o => o.setName('ping_role').setDescription('Optional role to ping'))
    .addChannelOption(o => textChannel(o.setName('channel').setDescription('Where to post')))
    .addAttachmentOption(o => o.setName('image').setDescription('Optional image/GIF')),

  new SlashCommandBuilder()
    .setName('ticket-panel')
    .setDescription('Post the button members use to create tickets.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addChannelOption(o => textChannel(o.setName('channel').setDescription('Where to post the ticket panel'))),

  new SlashCommandBuilder()
    .setName('staff')
    .setDescription('Staff role, Roblox registration, and shift tools.')
    .addSubcommand(s => s.setName('add').setDescription('Give a staff role to a member.')
      .addUserOption(o => o.setName('member').setDescription('Member').setRequired(true))
      .addRoleOption(o => o.setName('role').setDescription('Staff role; defaults to configured staff role')))
    .addSubcommand(s => s.setName('remove').setDescription('Remove a staff role from a member.')
      .addUserOption(o => o.setName('member').setDescription('Member').setRequired(true))
      .addRoleOption(o => o.setName('role').setDescription('Staff role; defaults to configured staff role')))
    .addSubcommand(s => s.setName('list').setDescription('List members with the configured staff role.'))
    .addSubcommand(s => s.setName('register').setDescription('Register a staff member with their Roblox account.')
      .addStringOption(o => o.setName('roblox_username').setDescription('Roblox username').setRequired(true))
      .addStringOption(o => o.setName('roblox_id').setDescription('Roblox user ID'))
      .addUserOption(o => o.setName('member').setDescription('Leave blank to register yourself'))
      .addRoleOption(o => o.setName('rank_role').setDescription('Staff rank role to save')))
    .addSubcommand(s => s.setName('profile').setDescription('View a staff profile.')
      .addUserOption(o => o.setName('member').setDescription('Leave blank for yourself')))
    .addSubcommand(s => s.setName('hours').setDescription('View worked hours.')
      .addUserOption(o => o.setName('member').setDescription('Leave blank for yourself')))
    .addSubcommand(s => s.setName('active').setDescription('Show currently clocked-in staff.')),

  new SlashCommandBuilder()
    .setName('clock-panel')
    .setDescription('Post the staff Clock In / Break / Clock Out panel.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addChannelOption(o => textChannel(o.setName('channel').setDescription('Where to post the panel'))),

  new SlashCommandBuilder()
    .setName('application')
    .setDescription('Create and manage custom applications.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand(s => s.setName('create').setDescription('Create a custom application.')
      .addStringOption(o => o.setName('name').setDescription('Example: DJ Application').setRequired(true))
      .addStringOption(o => o.setName('description').setDescription('Application description'))
      .addStringOption(o => o.setName('gif_url').setDescription('Optional GIF/image URL')))
    .addSubcommand(s => s.setName('add-question').setDescription('Add a question to an application.')
      .addStringOption(o => o.setName('application').setDescription('Application ID or exact name').setRequired(true))
      .addStringOption(o => o.setName('question').setDescription('Question applicants should answer').setRequired(true)))
    .addSubcommand(s => s.setName('remove-question').setDescription('Remove a question by number.')
      .addStringOption(o => o.setName('application').setDescription('Application ID or exact name').setRequired(true))
      .addIntegerOption(o => o.setName('number').setDescription('Question number').setRequired(true).setMinValue(1)))
    .addSubcommand(s => s.setName('configure').setDescription('Set reviewers, results channel, and accepted role.')
      .addStringOption(o => o.setName('application').setDescription('Application ID or exact name').setRequired(true))
      .addChannelOption(o => textChannel(o.setName('review_channel').setDescription('Where completed applications go')))
      .addRoleOption(o => o.setName('review_role').setDescription('Role allowed to review applications'))
      .addRoleOption(o => o.setName('accept_role').setDescription('Role automatically given on acceptance'))
      .addStringOption(o => o.setName('gif_url').setDescription('Optional panel GIF/image URL')))
    .addSubcommand(s => s.setName('panel').setDescription('Post an Apply button for an application.')
      .addStringOption(o => o.setName('application').setDescription('Application ID or exact name').setRequired(true))
      .addChannelOption(o => textChannel(o.setName('channel').setDescription('Where to post the Apply panel'))))
    .addSubcommand(s => s.setName('toggle').setDescription('Open or close an application.')
      .addStringOption(o => o.setName('application').setDescription('Application ID or exact name').setRequired(true))
      .addBooleanOption(o => o.setName('open').setDescription('True = open, false = closed').setRequired(true)))
    .addSubcommand(s => s.setName('list').setDescription('List custom applications.'))
    .addSubcommand(s => s.setName('delete').setDescription('Delete an application builder.')
      .addStringOption(o => o.setName('application').setDescription('Application ID or exact name').setRequired(true))),

  new SlashCommandBuilder()
    .setName('welcome')
    .setDescription('Configure welcome messages.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand(s => s.setName('setup').setDescription('Configure the welcome message.')
      .addChannelOption(o => textChannel(o.setName('channel').setDescription('Welcome channel').setRequired(true)))
      .addStringOption(o => o.setName('message').setDescription('Supports {user}, {server}, {memberCount}, {inviter}'))
      .addStringOption(o => o.setName('gif_url').setDescription('Optional GIF/image URL'))
      .addRoleOption(o => o.setName('auto_role').setDescription('Optional role automatically given on join'))
      .addBooleanOption(o => o.setName('enabled').setDescription('Enable welcome messages')))
    .addSubcommand(s => s.setName('test').setDescription('Send a test welcome message.')),

  new SlashCommandBuilder()
    .setName('leave')
    .setDescription('Configure leave messages.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand(s => s.setName('setup').setDescription('Configure the leave message.')
      .addChannelOption(o => textChannel(o.setName('channel').setDescription('Leave channel').setRequired(true)))
      .addStringOption(o => o.setName('message').setDescription('Supports {user}, {server}, {memberCount}, {inviter}'))
      .addStringOption(o => o.setName('gif_url').setDescription('Optional GIF/image URL'))
      .addBooleanOption(o => o.setName('enabled').setDescription('Enable leave messages')))
    .addSubcommand(s => s.setName('test').setDescription('Send a test leave message.')),

  new SlashCommandBuilder()
    .setName('levels')
    .setDescription('Configure the XP/level system.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand(s => s.setName('setup').setDescription('Enable levels and set the level-up channel.')
      .addChannelOption(o => textChannel(o.setName('channel').setDescription('Level-up channel')))
      .addStringOption(o => o.setName('gif_url').setDescription('Optional level-up GIF/image URL'))
      .addBooleanOption(o => o.setName('enabled').setDescription('Enable or disable levels').setRequired(true)))
    .addSubcommand(s => s.setName('reward-add').setDescription('Give a role when someone reaches a level.')
      .addIntegerOption(o => o.setName('level').setDescription('Required level').setRequired(true).setMinValue(1))
      .addRoleOption(o => o.setName('role').setDescription('Reward role').setRequired(true)))
    .addSubcommand(s => s.setName('reward-remove').setDescription('Remove a level reward.')
      .addIntegerOption(o => o.setName('level').setDescription('Level reward to remove').setRequired(true).setMinValue(1))),

  new SlashCommandBuilder()
    .setName('rank')
    .setDescription('Show a member level/profile.')
    .addUserOption(o => o.setName('member').setDescription('Leave blank for yourself')),

  new SlashCommandBuilder()
    .setName('leaderboard')
    .setDescription('Show the server XP leaderboard.'),

  new SlashCommandBuilder()
    .setName('logs')
    .setDescription('Choose channels for server logs.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand(s => s.setName('setup').setDescription('Configure log channels.')
      .addChannelOption(o => textChannel(o.setName('join_leave').setDescription('Member join/leave logs')))
      .addChannelOption(o => textChannel(o.setName('messages').setDescription('Deleted/edited message logs')))
      .addChannelOption(o => textChannel(o.setName('staff').setDescription('Staff/clock logs')))
      .addChannelOption(o => textChannel(o.setName('invites').setDescription('Invite join/leave logs')))
      .addChannelOption(o => textChannel(o.setName('applications').setDescription('Application action logs')))
      .addChannelOption(o => textChannel(o.setName('moderation').setDescription('Ban/member change logs')))),

  new SlashCommandBuilder()
    .setName('invites')
    .setDescription('Invite tracking and bonus invites.')
    .addSubcommand(s => s.setName('stats').setDescription('View invite stats.')
      .addUserOption(o => o.setName('member').setDescription('Leave blank for yourself')))
    .addSubcommand(s => s.setName('bonus').setDescription('Add or subtract bonus invites.')
      .addUserOption(o => o.setName('member').setDescription('Member').setRequired(true))
      .addIntegerOption(o => o.setName('amount').setDescription('Can be positive or negative').setRequired(true))),

  new SlashCommandBuilder()
    .setName('inviteleaderboard')
    .setDescription('Show the server invite leaderboard.'),

  new SlashCommandBuilder()
    .setName('customrole')
    .setDescription('Create and manage Discord roles.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles)
    .addSubcommand(s => s.setName('create').setDescription('Create a role.')
      .addStringOption(o => o.setName('name').setDescription('Role name').setRequired(true))
      .addStringOption(o => o.setName('color').setDescription('Hex color, e.g. #FF69B4'))
      .addBooleanOption(o => o.setName('mentionable').setDescription('Can members mention it?'))
      .addBooleanOption(o => o.setName('hoist').setDescription('Show separately in member list?')))
    .addSubcommand(s => s.setName('delete').setDescription('Delete a role.')
      .addRoleOption(o => o.setName('role').setDescription('Role').setRequired(true)))
    .addSubcommand(s => s.setName('give').setDescription('Give a role to a member.')
      .addUserOption(o => o.setName('member').setDescription('Member').setRequired(true))
      .addRoleOption(o => o.setName('role').setDescription('Role').setRequired(true)))
    .addSubcommand(s => s.setName('remove').setDescription('Remove a role from a member.')
      .addUserOption(o => o.setName('member').setDescription('Member').setRequired(true))
      .addRoleOption(o => o.setName('role').setDescription('Role').setRequired(true))),

  new SlashCommandBuilder()
    .setName('rolepanel')
    .setDescription('Create unlimited self-role panel setups.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles)
    .addSubcommand(s => s.setName('create').setDescription('Create a role panel.')
      .addStringOption(o => o.setName('name').setDescription('Panel name').setRequired(true))
      .addStringOption(o => o.setName('description').setDescription('Panel description'))
      .addStringOption(o => o.setName('gif_url').setDescription('Optional panel GIF/image URL'))
      .addBooleanOption(o => o.setName('single_choice').setDescription('Only allow one role from the whole panel')))
    .addSubcommand(s => s.setName('add').setDescription('Add a role to a panel.')
      .addIntegerOption(o => o.setName('panel_id').setDescription('Role panel ID').setRequired(true))
      .addRoleOption(o => o.setName('role').setDescription('Role').setRequired(true))
      .addStringOption(o => o.setName('label').setDescription('Optional display label'))
      .addStringOption(o => o.setName('emoji').setDescription('Optional emoji')))
    .addSubcommand(s => s.setName('remove').setDescription('Remove a role from a panel.')
      .addIntegerOption(o => o.setName('panel_id').setDescription('Role panel ID').setRequired(true))
      .addRoleOption(o => o.setName('role').setDescription('Role').setRequired(true)))
    .addSubcommand(s => s.setName('post').setDescription('Post a self-role panel.')
      .addIntegerOption(o => o.setName('panel_id').setDescription('Role panel ID').setRequired(true))
      .addChannelOption(o => textChannel(o.setName('channel').setDescription('Where to post').setRequired(true))))
    .addSubcommand(s => s.setName('list').setDescription('List role panels.'))
    .addSubcommand(s => s.setName('delete').setDescription('Delete a role panel.')
      .addIntegerOption(o => o.setName('panel_id').setDescription('Role panel ID').setRequired(true))),

  new SlashCommandBuilder()
    .setName('daily')
    .setDescription('Good morning, good night, prayer, and custom scheduled messages.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand(s => s.setName('create').setDescription('Create a daily scheduled message.')
      .addStringOption(o => o.setName('name').setDescription('Schedule name').setRequired(true))
      .addStringOption(o => o.setName('type').setDescription('Message type').setRequired(true)
        .addChoices(
          { name: 'Good Morning', value: 'morning' },
          { name: 'Good Night', value: 'night' },
          { name: 'Prayer', value: 'prayer' },
          { name: 'Custom', value: 'custom' }
        ))
      .addChannelOption(o => textChannel(o.setName('channel').setDescription('Channel').setRequired(true)))
      .addStringOption(o => o.setName('time').setDescription('24-hour time, e.g. 09:00 or 22:30').setRequired(true))
      .addStringOption(o => o.setName('message').setDescription('First message in the rotation').setRequired(true))
      .addStringOption(o => o.setName('timezone').setDescription('Example: America/New_York'))
      .addRoleOption(o => o.setName('ping_role').setDescription('Optional role ping'))
      .addStringOption(o => o.setName('gif_url').setDescription('Optional GIF/image URL')))
    .addSubcommand(s => s.setName('add-message').setDescription('Add another message to the random rotation.')
      .addIntegerOption(o => o.setName('schedule_id').setDescription('Schedule ID').setRequired(true))
      .addStringOption(o => o.setName('message').setDescription('Message').setRequired(true)))
    .addSubcommand(s => s.setName('remove-message').setDescription('Remove a message from the rotation by number.')
      .addIntegerOption(o => o.setName('schedule_id').setDescription('Schedule ID').setRequired(true))
      .addIntegerOption(o => o.setName('number').setDescription('Message number').setRequired(true).setMinValue(1)))
    .addSubcommand(s => s.setName('edit').setDescription('Edit a daily schedule.')
      .addIntegerOption(o => o.setName('schedule_id').setDescription('Schedule ID').setRequired(true))
      .addChannelOption(o => textChannel(o.setName('channel').setDescription('New channel')))
      .addStringOption(o => o.setName('time').setDescription('New HH:MM time'))
      .addStringOption(o => o.setName('timezone').setDescription('New timezone'))
      .addRoleOption(o => o.setName('ping_role').setDescription('New ping role'))
      .addStringOption(o => o.setName('gif_url').setDescription('New GIF/image URL')))
    .addSubcommand(s => s.setName('toggle').setDescription('Enable or disable a schedule.')
      .addIntegerOption(o => o.setName('schedule_id').setDescription('Schedule ID').setRequired(true))
      .addBooleanOption(o => o.setName('enabled').setDescription('Enabled?').setRequired(true)))
    .addSubcommand(s => s.setName('list').setDescription('List scheduled messages.'))
    .addSubcommand(s => s.setName('delete').setDescription('Delete a schedule.')
      .addIntegerOption(o => o.setName('schedule_id').setDescription('Schedule ID').setRequired(true))),

  new SlashCommandBuilder()
    .setName('network')
    .setDescription('Show all connected club servers the bot is currently in.')
];

export const commandJSON = commandBuilders.map(c => c.toJSON());
