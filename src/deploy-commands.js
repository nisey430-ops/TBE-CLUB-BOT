import 'dotenv/config';
import { REST, Routes } from 'discord.js';
import { commandJSON } from './commands.js';

const token = process.env.DISCORD_TOKEN;
const clientId = process.env.CLIENT_ID;
const devGuildId = process.env.DEV_GUILD_ID;

if (!token || !clientId) {
  console.error('Missing DISCORD_TOKEN or CLIENT_ID in .env');
  process.exit(1);
}

const rest = new REST({ version: '10' }).setToken(token);

try {
  if (devGuildId) {
    await rest.put(Routes.applicationGuildCommands(clientId, devGuildId), { body: commandJSON });
    console.log(`Registered ${commandJSON.length} commands in test guild ${devGuildId}.`);
  } else {
    await rest.put(Routes.applicationCommands(clientId), { body: commandJSON });
    console.log(`Registered ${commandJSON.length} global commands.`);
  }
} catch (error) {
  console.error(error);
  process.exit(1);
}
