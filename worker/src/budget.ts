import { DurableObject } from 'cloudflare:workers';

/**
 * Daily per-client cost budget, so that one client cannot use up the account's daily
 * Workers AI allocation. A single instance handles every reservation; Durable Object
 * input gates make the read-check-write below atomic.
 */
export class UsageBudget extends DurableObject {
  async reserve(client: string, cost: number, limit: number): Promise<boolean> {
    const storage = this.ctx.storage;
    const day = new Date().toISOString().slice(0, 10);
    if ((await storage.get<string>('day')) !== day) {
      await storage.deleteAll();
      await storage.put('day', day);
    }
    const key = `client:${client}`;
    const used = (await storage.get<number>(key)) ?? 0;
    if (used + cost > limit) return false;
    await storage.put(key, used + cost);
    return true;
  }
}
