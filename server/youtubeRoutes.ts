import crypto from 'node:crypto';
import type { Express, Request, Response } from 'express';
import { db } from './db.ts';
import {
  generateYouTubeAiReply,
  getYouTubeBotSettings,
  getYouTubeConfigStatus,
  listYouTubeChannels,
  listYouTubeCommentLogs,
  postYouTubeCommentReply,
  resolveYouTubeChannelInput,
  scanYouTubeChannelsNow,
  updateYouTubeBotSettings,
  type YouTubeCommentLogRow,
} from './youtubeBot.ts';

export function registerYouTubeRoutes(app: Express): void {
  app.get('/api/youtube-bot/overview', (req: Request, res: Response) => {
    try {
      const statusFilter = typeof req.query.status === 'string' ? req.query.status : undefined;
      res.json({
        ok: true,
        config: getYouTubeConfigStatus(),
        settings: getYouTubeBotSettings(),
        channels: listYouTubeChannels(),
        comments: listYouTubeCommentLogs(60, statusFilter),
      });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Failed to load YouTube bot' });
    }
  });

  app.post('/api/youtube-bot/settings', (req: Request, res: Response) => {
    const body = (req.body || {}) as {
      watcherEnabled?: boolean;
      intervalSec?: number;
      notifyDiscordChannelId?: string;
    };
    const settings = updateYouTubeBotSettings(body);
    res.json({ ok: true, settings });
  });

  app.post('/api/youtube-bot/channels', async (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        input?: string;
        replyMode?: 'auto' | 'approval';
        customPrompt?: string;
        keywords?: string;
        maxRepliesPerScan?: number;
      };
      const rawInput = String(body.input || '').trim();
      if (!rawInput) {
        res.status(400).json({ ok: false, error: 'أدخل رابط قناة يوتيوب أو @handle أو معرّف UC...' });
        return;
      }

      const resolved = await resolveYouTubeChannelInput(rawInput);
      const id = `ytch_${crypto.randomBytes(4).toString('hex')}`;
      const now = new Date().toISOString();
      const replyMode = body.replyMode === 'approval' ? 'approval' : 'auto';
      const maxPerScan = Math.max(1, Math.min(15, Number(body.maxRepliesPerScan || 3)));

      db.prepare(
        `INSERT INTO youtube_channels
          (id, channel_id, handle_or_url, title, avatar_url, uploads_playlist_id, enabled, reply_mode, custom_prompt, keywords, max_replies_per_scan, last_checked_at, replies_count, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, '', 0, ?)
         ON CONFLICT(channel_id) DO UPDATE SET
           title = excluded.title,
           avatar_url = CASE WHEN excluded.avatar_url != '' THEN excluded.avatar_url ELSE youtube_channels.avatar_url END,
           uploads_playlist_id = CASE WHEN excluded.uploads_playlist_id != '' THEN excluded.uploads_playlist_id ELSE youtube_channels.uploads_playlist_id END,
           reply_mode = excluded.reply_mode,
           custom_prompt = excluded.custom_prompt,
           keywords = excluded.keywords,
           max_replies_per_scan = excluded.max_replies_per_scan,
           enabled = 1`
      ).run(
        id,
        resolved.channelId,
        rawInput.slice(0, 200),
        resolved.title.slice(0, 120),
        resolved.avatarUrl.slice(0, 300),
        resolved.uploadsPlaylistId,
        replyMode,
        String(body.customPrompt || '').trim().slice(0, 600),
        String(body.keywords || '').trim().slice(0, 300),
        maxPerScan,
        now
      );

      res.json({ ok: true, channels: listYouTubeChannels(), resolved });
    } catch (err) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : 'تعذر إضافة القناة.' });
    }
  });

  app.patch('/api/youtube-bot/channels/:id', (req: Request, res: Response) => {
    const id = String(req.params.id || '').trim();
    const body = (req.body || {}) as {
      enabled?: boolean;
      replyMode?: 'auto' | 'approval';
      customPrompt?: string;
      keywords?: string;
      maxRepliesPerScan?: number;
    };
    const row = db.prepare('SELECT id FROM youtube_channels WHERE id = ?').get(id);
    if (!row) {
      res.status(404).json({ ok: false, error: 'القناة غير موجودة.' });
      return;
    }
    if (typeof body.enabled === 'boolean') {
      db.prepare('UPDATE youtube_channels SET enabled = ? WHERE id = ?').run(body.enabled ? 1 : 0, id);
    }
    if (body.replyMode === 'auto' || body.replyMode === 'approval') {
      db.prepare('UPDATE youtube_channels SET reply_mode = ? WHERE id = ?').run(body.replyMode, id);
    }
    if (typeof body.customPrompt === 'string') {
      db.prepare('UPDATE youtube_channels SET custom_prompt = ? WHERE id = ?').run(body.customPrompt.slice(0, 600), id);
    }
    if (typeof body.keywords === 'string') {
      db.prepare('UPDATE youtube_channels SET keywords = ? WHERE id = ?').run(body.keywords.slice(0, 300), id);
    }
    if (typeof body.maxRepliesPerScan === 'number' && Number.isFinite(body.maxRepliesPerScan)) {
      db.prepare('UPDATE youtube_channels SET max_replies_per_scan = ? WHERE id = ?').run(
        Math.max(1, Math.min(15, Math.round(body.maxRepliesPerScan))),
        id
      );
    }
    res.json({ ok: true, channels: listYouTubeChannels() });
  });

  app.delete('/api/youtube-bot/channels/:id', (req: Request, res: Response) => {
    const id = String(req.params.id || '').trim();
    db.prepare('DELETE FROM youtube_channels WHERE id = ?').run(id);
    res.json({ ok: true, channels: listYouTubeChannels() });
  });

  app.post('/api/youtube-bot/scan', async (_req: Request, res: Response) => {
    const result = await scanYouTubeChannelsNow();
    res.json({
      ...result,
      comments: listYouTubeCommentLogs(60),
      channels: listYouTubeChannels(),
      settings: getYouTubeBotSettings(),
    });
  });

  app.post('/api/youtube-bot/comments/:id/reply', async (req: Request, res: Response) => {
    try {
      const id = String(req.params.id || '').trim();
      const customText = String((req.body || {}).replyText || '').trim();
      const row = db
        .prepare('SELECT * FROM youtube_comment_logs WHERE id = ?')
        .get(id) as YouTubeCommentLogRow | undefined;
      if (!row) {
        res.status(404).json({ ok: false, error: 'التعليق غير موجود.' });
        return;
      }
      const textToPost = customText || row.reply_text;
      if (!textToPost) {
        res.status(400).json({ ok: false, error: 'اكتب نص الرد أولاً.' });
        return;
      }
      const posted = await postYouTubeCommentReply(row.comment_id, textToPost);
      const ts = new Date().toISOString();
      if (!posted.ok) {
        db.prepare('UPDATE youtube_comment_logs SET status = ?, error = ?, reply_text = ?, updated_at = ? WHERE id = ?').run(
          'failed',
          posted.error || 'Failed to post reply',
          textToPost,
          ts,
          id
        );
        res.status(422).json({ ok: false, error: posted.error || 'تعذر نشر الرد على يوتيوب.' });
        return;
      }
      db.prepare('UPDATE youtube_comment_logs SET status = ?, error = ?, reply_text = ?, reply_id = ?, updated_at = ? WHERE id = ?').run(
        'replied',
        '',
        textToPost,
        posted.replyId || '',
        ts,
        id
      );
      db.prepare('UPDATE youtube_channels SET replies_count = replies_count + 1 WHERE id = ?').run(row.channel_row_id);
      res.json({ ok: true, comments: listYouTubeCommentLogs(60), channels: listYouTubeChannels() });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Reply failed' });
    }
  });

  app.post('/api/youtube-bot/comments/:id/skip', (req: Request, res: Response) => {
    const id = String(req.params.id || '').trim();
    db.prepare('UPDATE youtube_comment_logs SET status = ?, updated_at = ? WHERE id = ?').run(
      'skipped',
      new Date().toISOString(),
      id
    );
    res.json({ ok: true, comments: listYouTubeCommentLogs(60) });
  });

  app.post('/api/youtube-bot/test-ai', async (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        channelTitle?: string;
        videoTitle?: string;
        authorName?: string;
        commentText?: string;
        customPrompt?: string;
      };
      const commentText = String(body.commentText || '').trim();
      if (!commentText) {
        res.status(400).json({ ok: false, error: 'اكتب تعليقاً تجريبياً أولاً.' });
        return;
      }
      const generated = await generateYouTubeAiReply({
        channelTitle: String(body.channelTitle || 'TIRO Channel'),
        videoTitle: String(body.videoTitle || 'فيديو جديد'),
        authorName: String(body.authorName || 'أحمد'),
        commentText,
        customPrompt: body.customPrompt,
      });
      res.json({ ok: true, ...generated });
    } catch (err) {
      res.status(502).json({
        ok: false,
        error: err instanceof Error ? err.message : 'تعذر توليد رد تجريبي الآن.',
      });
    }
  });
}
