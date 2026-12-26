import { config } from './config.js';
import { getDb, getRuntimeState, setRuntimeState } from './db.js';
import { TmsClient } from './tmsClient.js';
import { startConversation } from './agent.js';
let pollTimer = null;
let isPolling = false;
export const pollStats = {
    lastPollAt: null,
    fetched: 0,
    created: 0,
    skippedExisting: 0,
    error: null,
};
/**
 * Paginated TMS NDR poller (recovers events dropped by webhooks).
 */
export async function pollTmsOnce(apiKey, maxPages = 1, perPage = 20) {
    if (isPolling)
        return pollStats;
    isPolling = true;
    try {
        const client = new TmsClient({ apiKey, enableChaos: true });
        const ndrs = await client.fetchNdrsPaginated(maxPages, perPage, 'open');
        const db = getDb();
        let created = 0;
        let skipped = 0;
        for (const ndr of ndrs) {
            const existing = db.prepare(`SELECT id FROM conversations WHERE awb = ?`).get(ndr.awb);
            if (existing) {
                skipped += 1;
                continue;
            }
            await startConversation({ ndr, tmsApiKey: apiKey, source: 'poller' });
            created += 1;
        }
        const now = new Date().toISOString();
        setRuntimeState('last_poll_at', now);
        pollStats.lastPollAt = now;
        pollStats.fetched = ndrs.length;
        pollStats.created = created;
        pollStats.skippedExisting = skipped;
        pollStats.error = null;
        return pollStats;
    }
    catch (err) {
        pollStats.error = err instanceof Error ? err.message : String(err);
        pollStats.lastPollAt = new Date().toISOString();
        return pollStats;
    }
    finally {
        isPolling = false;
    }
}
export function startBackgroundPoller() {
    if (pollTimer || !config.tmsApiKey || config.tmsPollIntervalSeconds <= 0)
        return;
    pollStats.lastPollAt = getRuntimeState('last_poll_at');
    pollTimer = setInterval(() => {
        void pollTmsOnce(config.tmsApiKey, 1, 25);
    }, config.tmsPollIntervalSeconds * 1000);
}
export function stopBackgroundPoller() {
    if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
    }
}
