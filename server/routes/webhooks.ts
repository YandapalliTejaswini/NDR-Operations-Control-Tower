import { Router } from 'express';
import crypto from 'node:crypto';
import { getDb } from '../db.js';
import { config } from '../config.js';
import { startConversation } from '../agent.js';
import type { TmsNdrEvent } from '../tmsClient.js';

export const webhooksRouter = Router();

/**
 * Webhook receiver for TMS ndr.created events.
 * Idempotent by event_id / awb (since webhooks can duplicate or drop — paired with poller).
 */
webhooksRouter.post('/tms', async (req, res) => {
  const db = getDb();
  const payload = req.body as {
    event_id?: string;
    event?: string;
    type?: string;
    data?: TmsNdrEvent;
    awb?: string;
  };
  const ndr = payload.data || (payload as unknown as TmsNdrEvent);
  const eventId =
    payload.event_id ||
    crypto.createHash('sha256').update(`${ndr?.awb || ''}:${ndr?.ndr_id || ''}:${payload.event || payload.type || 'ndr.created'}`).digest('hex').slice(0, 18);

  const dup = db.prepare(`SELECT event_id FROM webhook_events WHERE event_id = ?`).get(eventId);
  if (dup) {
    res.json({ status: 'duplicate_ignored', event_id: eventId });
    return;
  }

  db.prepare(`
    INSERT INTO webhook_events (event_id, event_type, awb, payload_json, processed, created_at)
    VALUES (?, ?, ?, ?, 0, ?)
  `).run(eventId, payload.event || payload.type || 'ndr.created', ndr?.awb || null, JSON.stringify(payload), new Date().toISOString());

  if (!ndr?.awb) {
    res.status(202).json({ status: 'accepted_no_awb', event_id: eventId });
    return;
  }

  try {
    const existingConv = db.prepare(`SELECT id FROM conversations WHERE awb = ?`).get(ndr.awb) as { id: string } | undefined;
    if (!existingConv) {
      await startConversation({
        ndr,
        tmsApiKey: config.tmsApiKey || undefined,
        source: 'webhook',
      });
    }
    db.prepare(`UPDATE webhook_events SET processed = 1 WHERE event_id = ?`).run(eventId);
    res.status(200).json({ status: 'processed', event_id: eventId, awb: ndr.awb });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Webhook processing failed' });
  }
});
