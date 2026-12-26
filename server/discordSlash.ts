import {
  REST,
  Routes,
  SlashCommandBuilder,
  ChatInputCommandInteraction,
  AutocompleteInteraction,
  ModalSubmitInteraction,
  ActionRowBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
} from 'discord.js';
import { runDiscordSmartAgent } from './discordActions';
import { setPerGuildBotProfile } from './discordGlobalProfile';
import {
  buildAndSendInteractiveEmbed,
  buildCapabilitiesEmbed,
  generateAiInteractiveEmbedDesign,
  getGuildUpdatesChannelId,
  learnAndEvolveSkill,
  recordAndAnnounceBotUpdate,
  setGuildUpdatesChannel,
} from './discordCapabilities';
import { listLearnedSkills, deleteLearnedSkillById, redactPrivateEmails } from './db';

export interface SlashCommandMeta {
  name: string;
  description: string;
  optionsCount: number;
}

export const BOT_GAME_TYPES = [
  'hub',
  'mafia',
  'spyfall',
  'connect4',
  'xo',
  'rps',
  'hangman',
  'scramble',
  'flags',
  'math_blitz',
  'emoji_quiz',
  'memory_cards',
  'blackjack',
  'trivia',
  'truth_or_dare',
  'would_you_rather',
  'guess_number',
];

export const BOT_SLASH_DEFINITIONS = [
  new SlashCommandBuilder()
    .setName('ask')
    .setDescription('Ask Tiro AI or command the bot across any mutual server or DM')
    .addStringOption((opt) =>
      opt.setName('prompt').setDescription('What would you like the bot to do or answer?').setRequired(true)
    )
    .addStringOption((opt) =>
      opt.setName('server').setDescription('Target server name or ID (optional)').setAutocomplete(true)
    ),

  new SlashCommandBuilder()
    .setName('say')
    .setDescription('Send a plain text or broadcast message to a server channel')
    .addStringOption((opt) =>
      opt.setName('message').setDescription('Message text to send').setRequired(true)
    )
    .addStringOption((opt) =>
      opt.setName('server').setDescription('Target server name or ID').setAutocomplete(true)
    )
    .addChannelOption((opt) =>
      opt.setName('channel').setDescription('Target text channel')
    ),

  new SlashCommandBuilder()
    .setName('embed')
    .setDescription('Create a custom interactive embed with buttons (AI or Manual Modal)')
    .addStringOption((opt) =>
      opt.setName('ai_prompt').setDescription('Describe what embed & buttons you want AI to create')
    )
    .addStringOption((opt) =>
      opt.setName('server').setDescription('Target server name or ID').setAutocomplete(true)
    )
    .addChannelOption((opt) =>
      opt.setName('channel').setDescription('Target channel for embed')
    ),

  new SlashCommandBuilder()
    .setName('game')
    .setDescription('Play any Discord game (XO, RPS, Hangman, Trivia, Connect4, etc.)')
    .addStringOption((opt) =>
      opt.setName('type')
        .setDescription('Game type')
        .setRequired(true)
        .addChoices(
          ...BOT_GAME_TYPES.map((t) => ({ name: t.replace('_', ' ').toUpperCase(), value: t }))
        )
    )
    .addUserOption((opt) => opt.setName('opponent').setDescription('Optional opponent user'))
    .addStringOption((opt) => opt.setName('server').setDescription('Target server').setAutocomplete(true)),

  new SlashCommandBuilder()
    .setName('giveaway')
    .setDescription('Manage professional server giveaways')
    .addStringOption((opt) =>
      opt.setName('action')
        .setDescription('Giveaway action')
        .setRequired(true)
        .addChoices(
          { name: 'Start Giveaway', value: 'start' },
          { name: 'End Giveaway', value: 'end' },
          { name: 'Reroll Winner', value: 'reroll' }
        )
    )
    .addStringOption((opt) => opt.setName('prize').setDescription('Prize title (for start)'))
    .addStringOption((opt) => opt.setName('duration').setDescription('Duration (e.g. 10m, 1h, 2d)')),

  new SlashCommandBuilder()
    .setName('voice')
    .setDescription('Control voice channels, Quran playback, or music streaming')
    .addStringOption((opt) =>
      opt.setName('action')
        .setDescription('Voice action')
        .setRequired(true)
        .addChoices(
          { name: 'Join Voice Channel', value: 'join' },
          { name: 'Leave Voice Channel', value: 'leave' },
          { name: 'Play Quran Surah or Audio', value: 'play' },
          { name: 'Pause / Resume / Stop', value: 'control' }
        )
    )
    .addStringOption((opt) => opt.setName('query').setDescription('Surah name or audio URL/query'))
    .addStringOption((opt) => opt.setName('server').setDescription('Target server').setAutocomplete(true)),

  new SlashCommandBuilder()
    .setName('role')
    .setDescription('Create, delete, assign, or remove server roles')
    .addStringOption((opt) =>
      opt.setName('action')
        .setDescription('Role action')
        .setRequired(true)
        .addChoices(
          { name: 'Create Role', value: 'create' },
          { name: 'Delete Role', value: 'delete' },
          { name: 'Give Role to User', value: 'give' },
          { name: 'Remove Role from User', value: 'remove' }
        )
    )
    .addStringOption((opt) => opt.setName('name').setDescription('Role name or ID'))
    .addStringOption((opt) => opt.setName('color').setDescription('Hex color (e.g. #FF0000)'))
    .addUserOption((opt) => opt.setName('user').setDescription('Target user for assign/remove'))
    .addStringOption((opt) => opt.setName('server').setDescription('Target server').setAutocomplete(true)),

  new SlashCommandBuilder()
    .setName('channel')
    .setDescription('Create, delete, lock, unlock, or clear server channels')
    .addStringOption((opt) =>
      opt.setName('action')
        .setDescription('Channel action')
        .setRequired(true)
        .addChoices(
          { name: 'Create Channel', value: 'create' },
          { name: 'Delete Channel', value: 'delete' },
          { name: 'Lock Channel', value: 'lock' },
          { name: 'Unlock Channel', value: 'unlock' },
          { name: 'Clear / Purge Messages', value: 'clear' }
        )
    )
    .addStringOption((opt) => opt.setName('name').setDescription('Channel name'))
    .addStringOption((opt) => opt.setName('type').setDescription('Type (text/voice)').addChoices({ name: 'Text', value: 'text' }, { name: 'Voice', value: 'voice' }))
    .addStringOption((opt) => opt.setName('server').setDescription('Target server').setAutocomplete(true)),

  new SlashCommandBuilder()
    .setName('bot-profile')
    .setDescription('Configure per-server bot avatar, nickname, or bio strictly inside a specific server')
    .addStringOption((opt) =>
      opt.setName('action')
        .setDescription('Profile action')
        .setRequired(true)
        .addChoices(
          { name: 'Change Avatar (URL)', value: 'avatar' },
          { name: 'Change Nickname', value: 'nick' },
          { name: 'Reset Avatar to Global', value: 'reset' }
        )
    )
    .addStringOption((opt) => opt.setName('value').setDescription('Image URL, nickname text, or AI description'))
    .addStringOption((opt) => opt.setName('server').setDescription('Target server').setAutocomplete(true)),

  new SlashCommandBuilder()
    .setName('learn')
    .setDescription('Teach Tiro a new skill or rule and optionally announce it to the updates channel')
    .addStringOption((opt) => opt.setName('trigger').setDescription('Trigger phrase or keyword').setRequired(true))
    .addStringOption((opt) => opt.setName('instruction').setDescription('What the bot should do when triggered').setRequired(true))
    .addBooleanOption((opt) => opt.setName('announce').setDescription('Announce update to updates channel?'))
    .addStringOption((opt) => opt.setName('server').setDescription('Target server').setAutocomplete(true)),

  new SlashCommandBuilder()
    .setName('updates')
    .setDescription('Configure bot updates channel and publish release logs')
    .addStringOption((opt) =>
      opt.setName('action')
        .setDescription('Updates action')
        .setRequired(true)
        .addChoices(
          { name: 'Set Updates Channel Here', value: 'set' },
          { name: 'List Recent Updates', value: 'list' }
        )
    )
    .addStringOption((opt) => opt.setName('server').setDescription('Target server').setAutocomplete(true)),

  new SlashCommandBuilder()
    .setName('monitor')
    .setDescription('Monitor websites, YouTube, or Twitch channels for live updates')
    .addStringOption((opt) =>
      opt.setName('action')
        .setDescription('Monitor action')
        .setRequired(true)
        .addChoices({ name: 'List Active Monitors', value: 'list' }, { name: 'Check Now', value: 'check' })
    )
    .addStringOption((opt) => opt.setName('server').setDescription('Target server').setAutocomplete(true)),

  new SlashCommandBuilder()
    .setName('help')
    .setDescription('Display complete catalog of Tiro bot capabilities and features'),
];

export async function registerBotSlashCommands(token: string, clientId: string): Promise<void> {
  try {
    const rest = new REST({ version: '10' }).setToken(token);
    const body = BOT_SLASH_DEFINITIONS.map((cmd) => cmd.toJSON());
    await rest.put(Routes.applicationCommands(clientId), { body });
    console.info(`[STAR VICE Discord Bot] Successfully registered ${body.length} global slash commands.`);
  } catch (err) {
    console.error('[STAR VICE Discord Bot] Failed to register slash commands:', err);
  }
}

export function getSlashCommandMetadata(): SlashCommandMeta[] {
  return BOT_SLASH_DEFINITIONS.map((cmd) => ({
    name: cmd.name,
    description: cmd.description,
    optionsCount: cmd.options.length,
  }));
}

export async function handleSlashCommandInteraction(interaction: ChatInputCommandInteraction): Promise<void> {
  const { commandName, options } = interaction;
  const serverArg = options.getString('server');

  if (commandName === 'help') {
    await interaction.reply({ embeds: [buildCapabilitiesEmbed()], ephemeral: true });
    return;
  }

  if (commandName === 'ask') {
    const prompt = options.getString('prompt', true);
    await interaction.deferReply();
    try {
      const agentRes = await runDiscordSmartAgent(serverArg ? `[Target Server: ${serverArg}] ${prompt}` : prompt, {
        client: interaction.client,
        callerId: interaction.user.id,
        callerUsername: interaction.user.tag,
        callerMember: interaction.guild && interaction.member ? (interaction.member as never) : null,
        isDm: !interaction.guildId,
        guild: interaction.guild ?? null,
        channel: interaction.channel ?? null,
        mentionedUserIds: [],
      });
      await interaction.editReply({
        content: redactPrivateEmails(agentRes.replyText || 'Done.'),
        ...(agentRes.embeds && agentRes.embeds.length > 0 ? { embeds: agentRes.embeds.slice(0, 10) } : {}),
        ...(agentRes.components && agentRes.components.length > 0 ? { components: agentRes.components.slice(0, 5) } : {}),
        ...(agentRes.allowedMentionUserIds && agentRes.allowedMentionUserIds.length > 0
          ? { allowedMentions: { users: agentRes.allowedMentionUserIds } }
          : { allowedMentions: { parse: [] } }),
      });
    } catch (err) {
      await interaction.editReply(`❌ Error executing request: ${err instanceof Error ? err.message : String(err)}`);
    }
    return;
  }

  if (commandName === 'embed') {
    const aiPrompt = options.getString('ai_prompt');
    const channel = options.getChannel('channel') || interaction.channel;
    if (!interaction.guild || !channel) {
      await interaction.reply({ content: '❌ This command requires a guild channel.', ephemeral: true });
      return;
    }

    if (aiPrompt) {
      await interaction.deferReply();
      try {
        const design = await generateAiInteractiveEmbedDesign(aiPrompt, interaction.guild);
        await buildAndSendInteractiveEmbed({
          guild: interaction.guild,
          channel: channel as never,
          title: design.title,
          description: design.description,
          colorHex: design.colorHex,
          footer: design.footer,
          fields: design.fields,
          buttons: design.buttons,
          createdBy: interaction.user.tag,
        });
        await interaction.editReply(`✅ Successfully generated and sent AI interactive embed to <#${channel.id}>!`);
      } catch (err) {
        await interaction.editReply(`❌ Failed to generate AI embed: ${err instanceof Error ? err.message : String(err)}`);
      }
      return;
    }

    const modal = new ModalBuilder()
      .setCustomId(`tiro_modal_embed:${channel.id}`)
      .setTitle('Custom Embed & Button Builder');

    const titleInput = new TextInputBuilder()
      .setCustomId('embed_title')
      .setLabel('Embed Title')
      .setStyle(TextInputStyle.Short)
      .setRequired(true);

    const descInput = new TextInputBuilder()
      .setCustomId('embed_desc')
      .setLabel('Embed Description (Markdown)')
      .setStyle(TextInputStyle.Paragraph)
      .setRequired(true);

    const colorInput = new TextInputBuilder()
      .setCustomId('embed_color')
      .setLabel('Color HEX (e.g. #5865F2)')
      .setStyle(TextInputStyle.Short)
      .setRequired(false);

    const btnInput = new TextInputBuilder()
      .setCustomId('embed_button')
      .setLabel('Button 1 (Label|Action|Value)')
      .setStyle(TextInputStyle.Short)
      .setPlaceholder('Verify|url|https://discord.com')
      .setRequired(false);

    modal.addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(titleInput),
      new ActionRowBuilder<TextInputBuilder>().addComponents(descInput),
      new ActionRowBuilder<TextInputBuilder>().addComponents(colorInput),
      new ActionRowBuilder<TextInputBuilder>().addComponents(btnInput)
    );

    await interaction.showModal(modal);
    return;
  }

  if (commandName === 'bot-profile') {
    const action = options.getString('action', true);
    const value = options.getString('value');
    const guild = interaction.guild;
    if (!guild) {
      await interaction.reply({ content: '❌ Please run this command inside the target server.', ephemeral: true });
      return;
    }

    await interaction.deferReply({ ephemeral: true });
    try {
      if (action === 'avatar') {
        if (!value) {
          await interaction.editReply('❌ Please provide an image URL for the avatar.');
          return;
        }
        const imgRes = await fetch(value).catch(() => null);
        const buf = imgRes && imgRes.ok ? Buffer.from(await imgRes.arrayBuffer()) : undefined;
        await setPerGuildBotProfile({ guildId: guild.id, avatarBuffer: buf });
        await interaction.editReply(`✅ Successfully updated bot avatar strictly inside **${guild.name}**!`);
      } else if (action === 'nick') {
        if (!value) {
          await interaction.editReply('❌ Please provide a nickname.');
          return;
        }
        await setPerGuildBotProfile({ guildId: guild.id, nick: value });
        await interaction.editReply(`✅ Successfully updated bot nickname to **${value}** in **${guild.name}**!`);
      } else if (action === 'reset') {
        await setPerGuildBotProfile({ guildId: guild.id, clearAvatar: true });
        await interaction.editReply(`✅ Reset bot avatar to global default in **${guild.name}**.`);
      }
    } catch (err) {
      await interaction.editReply(`❌ Error updating bot profile: ${err instanceof Error ? err.message : String(err)}`);
    }
    return;
  }

  if (commandName === 'learn') {
    const trigger = options.getString('trigger', true);
    const instruction = options.getString('instruction', true);
    const announce = options.getBoolean('announce') ?? true;
    const guild = interaction.guild;

    await interaction.deferReply();
    try {
      await learnAndEvolveSkill({
        triggerPhrase: trigger,
        instruction,
        userProblemOrGoal: `Taught via /learn command by ${interaction.user.tag}`,
        announceUpdate: announce,
        guildId: guild?.id,
        createdBy: interaction.user.tag,
      });
      await interaction.editReply(`✅ Tiro successfully learned new skill for trigger **"${trigger}"** and evolved!`);
    } catch (err) {
      await interaction.editReply(`❌ Error learning skill: ${err instanceof Error ? err.message : String(err)}`);
    }
    return;
  }

  if (commandName === 'updates') {
    const action = options.getString('action', true);
    const guild = interaction.guild;
    if (!guild) {
      await interaction.reply({ content: '❌ Run this command inside a server.', ephemeral: true });
      return;
    }

    if (action === 'set') {
      const channel = interaction.channel;
      if (!channel) return;
      await setGuildUpdatesChannel(guild.id, channel.id);
      await interaction.reply({ content: `✅ Set updates announcement channel to <#${channel.id}> for **${guild.name}**.`, ephemeral: true });
      return;
    }

    if (action === 'list') {
      const updatesChId = getGuildUpdatesChannelId(guild.id);
      await interaction.reply({
        content: `📢 Updates channel is currently: ${updatesChId ? `<#${updatesChId}>` : 'Not set (use /updates set in desired channel)'}`,
        ephemeral: true,
      });
      return;
    }
    return;
  }

  await interaction.deferReply();
  try {
    const agentRes = await runDiscordSmartAgent(`Execute Discord command /${commandName} with options: ${JSON.stringify(options.data)}`, {
      client: interaction.client,
      callerId: interaction.user.id,
      callerUsername: interaction.user.tag,
      callerMember: interaction.guild && interaction.member ? (interaction.member as never) : null,
      isDm: !interaction.guildId,
      guild: interaction.guild ?? null,
      channel: interaction.channel ?? null,
      mentionedUserIds: [],
    });
    await interaction.editReply({
      content: redactPrivateEmails(agentRes.replyText || 'Command executed successfully.'),
      ...(agentRes.embeds && agentRes.embeds.length > 0 ? { embeds: agentRes.embeds.slice(0, 10) } : {}),
      ...(agentRes.components && agentRes.components.length > 0 ? { components: agentRes.components.slice(0, 5) } : {}),
      ...(agentRes.allowedMentionUserIds && agentRes.allowedMentionUserIds.length > 0
        ? { allowedMentions: { users: agentRes.allowedMentionUserIds } }
        : { allowedMentions: { parse: [] } }),
    });
  } catch (err) {
    await interaction.editReply(`❌ Command error: ${err instanceof Error ? err.message : String(err)}`);
  }
}

export async function handleAutocompleteInteraction(interaction: AutocompleteInteraction): Promise<void> {
  const focused = interaction.options.getFocused(true);
  if (focused.name === 'server') {
    const client = interaction.client;
    const guilds = Array.from(client.guilds.cache.values());
    const query = (focused.value || '').toLowerCase();
    const filtered = guilds
      .filter((g) => g.name.toLowerCase().includes(query) || g.id.includes(query))
      .slice(0, 25)
      .map((g) => ({ name: g.name, value: g.id }));
    await interaction.respond(filtered);
  }
}

export async function handleModalSubmitInteraction(interaction: ModalSubmitInteraction): Promise<void> {
  if (interaction.customId.startsWith('tiro_modal_embed:')) {
    const channelId = interaction.customId.split(':')[1];
    const channel = await interaction.client.channels.fetch(channelId).catch(() => null);
    if (!channel || !channel.isTextBased()) {
      await interaction.reply({ content: '❌ Target channel not found.', ephemeral: true });
      return;
    }

    const title = interaction.fields.getTextInputValue('embed_title');
    const description = interaction.fields.getTextInputValue('embed_desc');
    const colorHex = interaction.fields.getTextInputValue('embed_color') || '#5865F2';
    const buttonStr = interaction.fields.getTextInputValue('embed_button');

    const buttons = buttonStr
      ? [
          {
            label: buttonStr.split('|')[0] || 'Click',
            actionType: (buttonStr.split('|')[1] as 'url' | 'role_toggle' | 'ticket' | 'reply') || 'url',
            url: buttonStr.split('|')[2] || 'https://discord.com',
          },
        ]
      : [];

    await interaction.deferReply({ ephemeral: true });
    try {
      await buildAndSendInteractiveEmbed({
        guild: interaction.guild,
        channel: channel as never,
        title,
        description,
        colorHex,
        buttons: buttons as never,
        createdBy: interaction.user.tag,
      });
      await interaction.editReply(`✅ Successfully published custom interactive embed to <#${channelId}>!`);
    } catch (err) {
      await interaction.editReply(`❌ Error sending embed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
}
