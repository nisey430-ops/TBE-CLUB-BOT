# TBE CLUB NETWORK BOT — V2

Multi-server Discord club management bot for events, staff, applications, community systems, logs, and scheduled messages.

## V2 features

### Staff + Roblox clock-ins
- Staff Roblox registration: `/staff register`
- Saves Roblox username, optional Roblox user ID, and staff rank role
- Clock In / Break / Resume / Clock Out / My Hours panel
- Shift notes at clock-out
- Staff profiles and worked-hour history
- Active staff view
- Automatic clock-out after 12 hours by default

### Custom applications
- Name applications anything you want
- Add as many saved questions as you need
- Applications can be opened/closed independently
- Applicants answer privately in DMs
- If DMs are blocked, the bot creates a temporary private application channel
- Review team gets Accept / Deny / Interview / Pending / View Answers buttons
- Accepted role can be given automatically
- Interview creates a private interview channel
- GIF/image URL support on application panels

### Welcome + leave
- Custom welcome and leave channels
- Custom messages with placeholders:
  - `{user}`
  - `{username}`
  - `{server}`
  - `{memberCount}`
  - `{inviter}`
- GIF/image URLs
- Welcome auto-role
- Test commands

### Levels
- Chat XP with anti-spam cooldown
- Voice XP every 5 minutes
- Event check-in XP bonus
- `/rank`
- `/leaderboard`
- Level reward roles
- Custom level-up GIF/image

### Invite logs
- Tracks which normal invite was used when Discord exposes it
- Real invites
- Left invites
- Bonus invites
- Invite leaderboard
- Join/leave invite logs
- Vanity/unknown invites are labeled unknown instead of guessed

### Full logs
Separate channels can be configured for:
- Join / leave
- Deleted / edited messages
- Staff clock-in activity
- Invite activity
- Applications
- Member/ban moderation changes

### Custom roles + role panels
- Create/delete/give/remove roles
- Create as many saved role panels as your Discord server limits allow
- Large panels automatically split across multiple select menus/messages
- Single-choice or multi-choice panels
- GIF/image URL on role panels

Discord itself limits how many total roles a server can have, so the bot cannot bypass Discord's server role limit.

### Daily messages
Create as many daily schedules as you want:
- Good Morning
- Good Night
- Prayer
- Custom

Each schedule supports:
- Exact time
- Timezone
- Channel
- Optional role ping
- GIF/image URL
- Multiple messages in a random rotation

### Existing V1 features still included
- Multi-server settings
- Flyer OCR event creation
- Review/Edit/Confirm before event ping
- Event RSVP and check-in
- Event reminders
- Club open/close
- Announcements
- Tickets
- Network list
- Owner/staff dashboard

## Discord Developer Portal settings

For all V2 features, open your bot in the Discord Developer Portal -> **Bot** and enable:

- **Server Members Intent**
- **Message Content Intent**

Message Content is needed for private application answers and message edit/delete logs.

## Recommended Discord bot permissions

While testing, Administrator is easiest. If you narrow permissions later, the bot needs enough permission for the features you enable, including:

- View Channels
- Send Messages
- Embed Links
- Attach Files
- Read Message History
- Manage Channels
- Manage Roles
- Manage Server / invite access for invite tracking

The bot's Discord role must be ABOVE any roles it needs to create/manage/give.

## First server setup

Run:

`/setup`

Then configure the extra systems you want:

- `/logs setup`
- `/welcome setup`
- `/leave setup`
- `/levels setup`
- `/clock-panel`
- `/application create`
- `/rolepanel create`
- `/daily create`

## Application example

1. `/application create name:DJ Application`
2. `/application add-question application:DJ Application question:What is your Roblox username?`
3. Repeat `add-question` for every question.
4. `/application configure application:DJ Application review_channel:#applications review_role:@Management accept_role:@DJ`
5. `/application panel application:DJ Application channel:#apply-here`

Members click **Apply** and answer privately.

## Staff clock-in example

1. Set the staff role in `/setup`.
2. Post `/clock-panel`.
3. Staff member runs `/staff register roblox_username:TheirRobloxName roblox_id:123456`.
4. Staff uses the Clock In panel.

## Daily message examples

Good morning:
`/daily create name:Morning type:Good Morning channel:#general time:09:00 message:Good morning family! Have a blessed day. timezone:America/New_York`

Prayer:
`/daily create name:Prayer type:Prayer channel:#general time:10:00 message:May everybody have peace, protection, wisdom, and a blessed day. timezone:America/New_York`

Add more messages to the rotation with `/daily add-message`.

## Updating commands

V2 automatically syncs its slash commands into every Discord server the bot is currently in whenever it starts. You normally do not need to run `npm run deploy` after V2 updates.

## Data

The bot stores settings/history in:

`data/store.json`

Do not delete that file if you want to keep staff hours, applications, levels, invite stats, schedules, and server settings.

On Sparked Host, normal Stop -> Start / Restart is fine. Avoid reinstalling the server after you have live data unless you first back up `data/store.json`.
