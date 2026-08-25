# EASY WINDOWS VERSION

For Windows, start with **FIRST-TIME-SETUP.bat**. After setup, use **START-BOT.bat**.

See `EASY-INSTRUCTIONS.txt` for the simplest instructions.

---

# Club Network Bot

A multi-server Discord club management starter bot.

## Included now

- Per-server club setup and saved settings
- Owner/control dashboard
- Open / close / club status controls
- Flyer OCR event creator
- Review -> edit -> confirm workflow before an event is posted
- Event role ping
- RSVP buttons
- Event check-in button
- Automatic 24h / 1h / 15m event reminders when a readable event time is detected
- Upcoming event list
- Cross-server network view
- Announcement creator
- Ticket panel + private ticket channels
- Staff add/remove/list tools
- Basic moderation logging hooks
- JSON storage (easy starter database; can be swapped for PostgreSQL later)

## Requirements

- Node.js 20+
- A Discord application/bot
- Bot permissions in each server you want it to manage

## 1. Create the bot

Go to the Discord Developer Portal, create an application, add a Bot, and copy:

- Application ID -> `CLIENT_ID`
- Bot token -> `DISCORD_TOKEN`

Do not share the bot token.

## 2. Enable bot intents

In the Developer Portal -> Bot:

- Server Members Intent: ON

The bot itself requests Guilds, GuildMembers, and GuildMessages.

## 3. Install

```bash
npm install
```

Copy `.env.example` to `.env` and fill it out.

For testing, put your test Discord server ID in `DEV_GUILD_ID`.

## 4. Register slash commands

```bash
npm run deploy
```

If `DEV_GUILD_ID` is set, commands are registered to only that test server.
If it is blank, commands are registered globally and Discord can take longer to update them.

## 5. Start

```bash
npm start
```

## First commands

Run `/setup` first in every server.

Recommended:
- club_name
- event_role
- staff_role
- events_channel
- club_channel
- logs_channel
- roblox_game
- timezone

Then use `/dashboard`.

## Flyer event flow

1. `/event flyer`
2. Attach the event flyer.
3. The bot runs OCR and extracts likely event information.
4. It shows a private review.
5. Use **Confirm & Post**, **Edit**, or **Cancel**.
6. Confirm posts the flyer + formatted event information and pings the configured Event role.
7. Members can RSVP and check in.

Flyer reading is intentionally review-first because highly stylized flyers can be misread by OCR.

## Important permissions

The bot may need:
- View Channels
- Send Messages
- Embed Links
- Attach Files
- Read Message History
- Manage Channels (tickets/status channel names)
- Manage Roles (staff add/remove)
- Mention Everyone (only if you choose roles the bot is allowed to mention)

For role management, the bot's role must be above the roles it needs to assign.

## Storage

Starter data is saved to `data/store.json`.

For a large public network, replace JSON storage with PostgreSQL or another production database.

## Main commands

- `/setup`
- `/dashboard`
- `/club open`
- `/club close`
- `/club status`
- `/event flyer`
- `/event manual`
- `/event list`
- `/announce`
- `/ticket-panel`
- `/staff add`
- `/staff remove`
- `/staff list`
- `/network`

## Next upgrades that fit this base

The architecture is ready to expand with:
- Roblox verification and group rank roles
- applications
- LOA and staff scheduling
- staff clock-ins
- guest lists
- VIP reservations
- DJ song requests
- giveaways
- birthdays
- activity/minutes
- analytics
- partner/ally management
- cross-server event broadcasting
- anonymous confessions/reports
- best-fit contests
- web dashboard
