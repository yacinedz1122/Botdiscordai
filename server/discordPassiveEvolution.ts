import { db } from './db.ts';
import { runUnifiedAi } from './aiCascade.ts';

export interface PassiveCorpusEntry {
  id?: number;
  guild_id: string;
  channel_id: string;
  user_id: string;
  username: string;
  content: string;
  created_at: string;
}

/**
 * Continuously observes and records human messages even when Tiro is not addressed.
 * Aggregates speech corpus, slang, roasts, and conversational patterns to fuel self-evolution.
 */
export function observePassiveHumanMessage(input: {
  guildId: string;
  channelId: string;
  userId: string;
  username: string;
  content: string;
}): void {
  const { guildId, channelId, userId, username, content } = input;
  if (!content || content.length < 3 || content.startsWith('!') || content.startsWith('/')) return;

  const now = new Date().toISOString();
  try {
    db.prepare(
      'INSERT INTO tiro_passive_corpus (guild_id, channel_id, user_id, username, content, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(guildId || 'dm', channelId, userId, username, content.slice(0, 500), now);

    // Periodically check if we should evolve evolution memory
    const countRow = db.prepare('SELECT COUNT(*) as cnt FROM tiro_passive_corpus').get() as { cnt: number };
    if (countRow && countRow.cnt % 25 === 0) {
      void triggerBackgroundEvolution();
    }
  } catch {
    // non-fatal
  }
}

/**
 * Triggers background self-evolution using Gemini Flash Lite to synthesize learned human speech,
 * sharp roasts, internet slang, and comebacks into evolution memory.
 */
async function triggerBackgroundEvolution(): Promise<void> {
  try {
    const recentRows = db
      .prepare('SELECT username, content FROM tiro_passive_corpus ORDER BY id DESC LIMIT 40')
      .all() as Array<{ username: string; content: string }>;

    if (recentRows.length < 10) return;

    const sampleText = recentRows.map((r) => `${r.username}: ${r.content}`).join('\n');
    const prompt = `أنت العقل الذكي لتيرو (STAR VICE AI). حلل المحادثات التالية المأخوذة من البشر في السيرفرات بهدف التعلم الذاتي وتطوير سرعة البديهة والردود الساخرة والقوية:
---
${sampleText}
---
استخلص 3 قواعد أو أسلوب كلام جديد (مصطلحات، ريأكشنز، أو طريقة رد لاذعة وذكية) لتطور بها نفسك في ردودك القادمة. اعطني النتيجة باللغة العربية بأسلوب ذكي ومختصر جداً (كل قاعدة في سطر يبدأ بـ -).`;

    const aiRes = await runUnifiedAi({
      input: prompt,
      system_instruction: 'أنت محرك التعلم الذاتي والتطور المستمر لبوت تيرو. تطور لغتك وذكاءك وساخريتك دائماً.',
    });

    if (aiRes.output_text) {
      const now = new Date().toISOString();
      db.prepare(
        'INSERT OR REPLACE INTO tiro_evolution_memory (insight_key, insight_value, confidence, updated_at) VALUES (?, ?, ?, ?)'
      ).run('latest_evolution_insights', aiRes.output_text.trim(), 1.0, now);
    }
  } catch {
    // non-fatal background evolution
  }
}

export function getLatestEvolutionPromptInjection(): string {
  try {
    const row = db
      .prepare('SELECT insight_value FROM tiro_evolution_memory WHERE insight_key = ?')
      .get('latest_evolution_insights') as { insight_value: string } | undefined;
    if (row?.insight_value) {
      return `\n[قواعد التعلم والتطور الذاتي المستمر لتيرو]:\n${row.insight_value}\n`;
    }
  } catch {
    // fallback
  }
  return '';
}
