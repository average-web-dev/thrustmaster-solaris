/**
 * Serialises writes and enforces a floor on how often they happen.
 *
 * Two reasons this exists. Interleaving matters: one colour change is four
 * packets that must reach the device in order, so two concurrent writes would
 * corrupt each other. And rate matters: the commit packets appear to persist
 * into the station's stored profile, which is likely flash.
 */

import { DEFAULT_MIN_WRITE_INTERVAL_MS } from './constants.js';
import { sleep } from './transport/led-writer.js';

export class WriteQueue {
  private tail: Promise<void> = Promise.resolve();
  private lastRunAt = 0;

  public constructor(
    private readonly minIntervalMs: number = DEFAULT_MIN_WRITE_INTERVAL_MS,
  ) {}

  /**
   * Queues a task. Rejections propagate to the returned promise but never break
   * the queue for later tasks.
   */
  public push<T>(task: () => Promise<T>): Promise<T> {
    const result = this.tail.then(async (): Promise<T> => {
      const wait = this.minIntervalMs - (Date.now() - this.lastRunAt);
      if (wait > 0) await sleep(wait);
      try {
        return await task();
      } finally {
        this.lastRunAt = Date.now();
      }
    });

    this.tail = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  /** Resolves once everything queued so far has finished. */
  public async drain(): Promise<void> {
    await this.tail;
  }
}
