/**
 * Reading raw input reports from a hidraw node.
 */

import { createReadStream, type ReadStream } from 'node:fs';
import { EventEmitter } from 'node:events';


export interface HidInputReaderEvents {
  report: [Buffer];
  error: [Error];
  close: [];
}

const EACCES = 'EACCES';

export class HidInputReader extends EventEmitter<HidInputReaderEvents> {
  private stream: ReadStream | null = null;
  private pending: Buffer = Buffer.alloc(0);

  public constructor(
    private readonly hidrawPath: string,
    private readonly reportSize: number,
  ) {
    super();
  }

  public get isReading(): boolean {
    return this.stream !== null;
  }

  /** Begins emitting `report` events. Safe to call twice. */
  public start(): void {
    if (this.stream) return;

    const stream = createReadStream(this.hidrawPath, { highWaterMark: this.reportSize });
    this.stream = stream;

    stream.on('data', (chunk: string | Buffer) => {
      this.consume(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
    });

    stream.on('error', (err: Error) => {
      this.emit('error', this.describe(err));
    });

    stream.on('close', () => {
      this.emit('close');
    });
  }

  /** Stops reading. Safe to call twice. */
  public stop(): void {
    this.stream?.destroy();
    this.stream = null;
    this.pending = Buffer.alloc(0);
  }

  /**
   * hidraw returns exactly one report per read, but the stream may still
   * coalesce chunks, so re-slice on the report boundary rather than trust it.
   */
  private consume(chunk: Buffer): void {
    this.pending = this.pending.length > 0 ? Buffer.concat([this.pending, chunk]) : chunk;

    while (this.pending.length >= this.reportSize) {
      this.emit('report', this.pending.subarray(0, this.reportSize));
      this.pending = this.pending.subarray(this.reportSize);
    }
  }

  private describe(err: Error): Error {
    const code: unknown = 'code' in err ? err.code : undefined;
    if (code === EACCES) {
      return new Error(
        `no permission to read ${this.hidrawPath}. Normally logind grants the logged-in ` +
          `user an ACL on hidraw nodes; check \`getfacl ${this.hidrawPath}\`.`,
      );
    }
    return err;
  }
}
