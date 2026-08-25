import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder
} from 'discord.js';

export function colorInt(hex = '#00D9D9') {
  const cleaned = String(hex).replace('#', '');
  const parsed = Number.parseInt(cleaned, 16);
  return Number.isFinite(parsed) ? parsed : 0x00D9D9;
}

export function clubEmbed(config, title, description = null) {
  const embed = new EmbedBuilder()
    .setColor(colorInt(config?.themeColor))
    .setTitle(title)
    .setTimestamp();

  if (description) embed.setDescription(description);
  if (config?.clubName) embed.setFooter({ text: config.clubName });
  return embed;
}

export function dashboardRows() {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('dash:open').setLabel('Open Club').setEmoji('🟢').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId('dash:close').setLabel('Close Club').setEmoji('🔴').setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId('dash:events').setLabel('Events').setEmoji('🎉').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId('dash:staff').setLabel('Staff').setEmoji('👑').setStyle(ButtonStyle.Secondary)
    ),
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('dash:status').setLabel('Club Status').setEmoji('📍').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId('dash:help').setLabel('Command Help').setEmoji('⚙️').setStyle(ButtonStyle.Secondary)
    )
  ];
}

export function eventReviewRows(eventId) {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`event:confirm:${eventId}`).setLabel('Confirm & Post').setEmoji('✅').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`event:edit:${eventId}`).setLabel('Edit').setEmoji('✏️').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId(`event:cancel:${eventId}`).setLabel('Cancel').setEmoji('🗑️').setStyle(ButtonStyle.Danger)
    )
  ];
}

export function eventPublicRows(eventId) {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`rsvp:going:${eventId}`).setLabel('Going').setEmoji('✅').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`rsvp:maybe:${eventId}`).setLabel('Maybe').setEmoji('🤔').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(`rsvp:no:${eventId}`).setLabel('Not Going').setEmoji('❌').setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId(`checkin:${eventId}`).setLabel('Check In').setEmoji('📍').setStyle(ButtonStyle.Primary)
    )
  ];
}

export function ticketPanelRow() {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('ticket:create').setLabel('Open Ticket').setEmoji('🎟️').setStyle(ButtonStyle.Primary)
    )
  ];
}
