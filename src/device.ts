/**
 * The main entry point: one connected device.
 */

import { EventEmitter } from 'node:events';

import {
  DEFAULT_AXIS_THRESHOLD,
  DEFAULT_MIN_WRITE_INTERVAL_MS,
  RGB_CHANNEL_COUNT,
} from './constants.js';
import { Color, type ColorInput } from './color.js';
import { LedTable } from './led-table.js';
import { InputReport } from './input-report.js';
import { Station, type StationOptions } from './station.js';
import type { UsbIdInput } from './usb-id.js';
import type { Zone } from './zone.js';
import type {
  AxisNameOf,
  Product,
  ProductInput,
  ZoneColorsOf,
  ZoneNameOf,
} from './products/product.js';
import type { Solaris } from './products/solaris.js';
import { LedWriter } from './transport/led-writer.js';
import { HidInputReader } from './transport/hid-input-reader.js';
import { HidrawLocator } from './transport/hidraw-locator.js';
import { WriteQueue } from './write-queue.js';
import { DeviceNotFoundError, NotOpenError } from './errors.js';

export interface ButtonEvent {
  /** 1-44, matching the numbering on the device. */
  readonly button: number;
  readonly pressed: boolean;
}

export interface AxisEvent<TProduct extends Product = Product> {
  readonly axis: AxisNameOf<TProduct>;
  /** Raw 16-bit value, centre `0x8000`. */
  readonly value: number;
  /** Position as -1..1, 0 at rest. */
  readonly normalized: number;
}

export interface HatEvent {
  readonly hat: number;
  readonly direction: string;
}

export interface DeviceEvents<TProduct extends Product = Product> {
  button: [ButtonEvent];
  axis: [AxisEvent<TProduct>];
  hat: [HatEvent];
  report: [InputReport<TProduct>];
  error: [Error];
}

/**
 * What {@link Device.apply} accepts per zone: one colour for the whole zone, or
 * exactly one colour per LED.
 */
export type ZoneColorMap<TProduct extends Product> = {
  readonly [TZone in ZoneNameOf<TProduct>]?: ColorInput | ZoneColorsOf<TProduct, TZone>;
};

/**
 * Distinguishes "one colour" from "a colour per LED".
 *
 * `[r, g, b]` is itself a valid colour, so an array of exactly three numbers is
 * read as a single RGB triple. That is only ambiguous for a zone with exactly
 * three LEDs — no Solaris zone has three — and there the triple wins. Pass hex
 * strings or `Color` values to paint three LEDs individually.
 */
function isSingleColor(value: ColorInput | readonly ColorInput[]): value is ColorInput {
  if (typeof value === 'string' || value instanceof Color) return true;
  if (!Array.isArray(value)) return true; // { r, g, b }

  const channels = value as readonly unknown[];
  return (
    channels.length === RGB_CHANNEL_COUNT &&
    channels.every((entry) => typeof entry === 'number')
  );
}

export interface DeviceOptions {
  /**
   * Read button and axis input as well as driving LEDs. Requires read access to
   * the device's hidraw node. Defaults to `false` — LED output alone needs no
   * input permissions.
   */
  readonly input?: boolean;

  /**
   * Floor on how often the LED table is written, in milliseconds.
   *
   * The commit packets appear to persist into the device's stored profile, which
   * is likely flash, so writes are rate limited. Lower this only if you know
   * that is safe on your hardware.
   */
  readonly minWriteIntervalMs?: number;

  /** Axis movement below this is not reported. Suppresses sensor noise. */
  readonly axisThreshold?: number;
}

/**
 * Extra fields accepted when {@link Device.open} is given a bare USB id instead
 * of a {@link Station} — the same things a `Station` would carry.
 */
export interface InlineStationOptions<TProduct extends Product = Solaris> extends DeviceOptions {
  /** Which joystick this is. Defaults to {@link Solaris}. */
  readonly product?: ProductInput<TProduct>;

  /** Label used in diagnostics. Defaults to the USB id. */
  readonly name?: string;

  /**
   * The device's idle colour — what every LED you do not explicitly set becomes
   * on each write.
   *
   * Defaults to black, i.e. everything else goes dark. Pass the colour your unit
   * actually rests at if you want to leave the rest of its LEDs alone.
   */
  readonly baseline?: ColorInput;
}

/**
 * A connected device.
 *
 * ```ts
 * const device = await Device.open('044f:042a', { baseline: '#9bff37' });
 * await device.apply({ button5: '#ff0000' });
 * await device.close();
 * ```
 *
 * LED changes are staged in an in-memory {@link LedTable} and written by
 * {@link commit}. This is deliberate: the device wants the entire table on every
 * write, so batching several changes into one commit is one device write rather
 * than several.
 */
export class Device<TProduct extends Product = Solaris> extends EventEmitter<DeviceEvents<TProduct>> {
  private readonly writer: LedWriter;
  private readonly queue: WriteQueue;
  private readonly axisThreshold: number;
  private readonly wantsInput: boolean;

  private reader: HidInputReader | null = null;
  private currentTable: LedTable<TProduct>;
  private lastWritten: string | null = null;
  private lastReport: InputReport<TProduct> | null = null;
  private opened = false;

  private constructor(
    public readonly station: Station<TProduct>,
    options: DeviceOptions,
  ) {
    super();
    this.writer = new LedWriter(station.id, station.product.led);
    this.queue = new WriteQueue(options.minWriteIntervalMs ?? DEFAULT_MIN_WRITE_INTERVAL_MS);
    this.axisThreshold = options.axisThreshold ?? DEFAULT_AXIS_THRESHOLD;
    this.wantsInput = options.input ?? false;
    this.currentTable = new LedTable(station.product, station.baseline);
  }

  /**
   * Connects to a device described by a {@link Station}.
   *
   * @throws {DeviceNotFoundError} if the device is not connected, or if input
   *   was requested and no hidraw node could be found for it.
   * @throws {PermissionDeniedError} if `/dev/bus/usb` is not writable.
   */
  public static async open<TProduct extends Product>(
    station: Station<TProduct>,
    options?: DeviceOptions,
  ): Promise<Device<TProduct>>;

  /**
   * Connects straight to a USB id, without building a {@link Station} first.
   *
   * ```ts
   * await Device.open('044f:042a', { baseline: '#9bff37', input: true });
   * await Device.open(0x042a, { name: 'right' });
   * ```
   *
   * Without a `baseline` every LED you do not set goes dark on the first write.
   */
  public static async open<TProduct extends Product = Solaris>(
    id: UsbIdInput,
    options?: InlineStationOptions<TProduct>,
  ): Promise<Device<TProduct>>;

  public static async open<TProduct extends Product>(
    target: Station<TProduct> | UsbIdInput,
    options: InlineStationOptions<TProduct> = {},
  ): Promise<Device<TProduct>> {
    const device = new Device(Device.toStation(target, options), options);
    await device.start();
    return device;
  }

  private static toStation<TProduct extends Product>(
    target: Station<TProduct> | UsbIdInput,
    options: InlineStationOptions<TProduct>,
  ): Station<TProduct> {
    if (target instanceof Station) return target;

    // Built conditionally: with exactOptionalPropertyTypes an explicit
    // `undefined` is not assignable to an optional property.
    const stationOptions: StationOptions<TProduct> = {
      ...(options.name === undefined ? {} : { name: options.name }),
      ...(options.product === undefined ? {} : { product: options.product }),
    };

    return new Station(target, options.baseline ?? Color.BLACK, stationOptions);
  }

  public get isOpen(): boolean {
    return this.opened;
  }

  /** The staged LED state. Mutating it directly is fine; call {@link commit} after. */
  public get table(): LedTable<TProduct> {
    return this.currentTable;
  }

  // -- LED output -----------------------------------------------------------

  /** Stages a colour for every LED of a zone. */
  public setZone(zone: Zone | ZoneNameOf<TProduct>, color: ColorInput): this {
    this.currentTable.setZone(zone, color);
    return this;
  }

  /**
   * Stages one colour per LED of a zone, in slot order.
   *
   * The list must hold exactly one colour per LED — `logo` has four, so four
   * colours.
   *
   * @throws {ZoneSizeMismatchError} if the count does not match the zone.
   */
  public setZoneColors<TZone extends ZoneNameOf<TProduct>>(
    zone: TZone,
    colors: ZoneColorsOf<TProduct, TZone>,
  ): this;
  public setZoneColors(zone: Zone, colors: readonly ColorInput[]): this;
  public setZoneColors(zone: Zone | string, colors: readonly ColorInput[]): this {
    // Resolving to a Zone first selects the non-generic overload, which keeps
    // the runtime length check without needing the compile-time zone size.
    this.currentTable.setZoneColors(this.station.product.zone(zone), colors);
    return this;
  }

  /** Stages a colour for a single raw slot. */
  public setSlot(slot: number, color: ColorInput): this {
    this.currentTable.setSlot(slot, color);
    return this;
  }

  /** Stages a colour for every LED. */
  public setAll(color: ColorInput): this {
    this.currentTable.setAll(color);
    return this;
  }

  /**
   * Writes the staged table to the device.
   *
   * Writes are serialised and rate limited. A commit that would change nothing
   * is skipped.
   *
   * @returns `true` if a write reached the device, `false` if it was redundant.
   * @throws {NotOpenError} if the connection is closed.
   */
  public async commit(): Promise<boolean> {
    if (!this.opened) {
      throw new NotOpenError('device is closed — open it before writing');
    }

    const snapshot = this.currentTable.clone();
    const fingerprint = snapshot.fingerprint();
    if (fingerprint === this.lastWritten) return false;

    return this.queue.push(async (): Promise<boolean> => {
      await this.writer.send(snapshot.toPackets());
      this.lastWritten = fingerprint;
      return true;
    });
  }

  /**
   * Stages several zones and commits in one call — the common case.
   *
   * ```ts
   * await base.apply({ button5: '#ff0000', logo: '#0000ff' });
   * ```
   */
  public async apply(colors: ZoneColorMap<TProduct>): Promise<boolean> {
    // Object.entries widens the key back to string and the value to a union
    // including undefined, neither of which survives the round trip.
    const entries = Object.entries(colors) as [string, ColorInput | readonly ColorInput[]][];

    for (const [name, value] of entries) {
      const zone = this.station.product.zone(name);
      if (isSingleColor(value)) this.currentTable.setZone(zone, value);
      else this.currentTable.setZoneColors(zone, value);
    }
    return this.commit();
  }

  /** Sets every LED back to the station's baseline colour and commits. */
  public async reset(): Promise<boolean> {
    this.currentTable.setAll(this.station.baseline);
    return this.commit();
  }

  /** Replaces the staged table wholesale. Does not write; call {@link commit}. */
  public setTable(table: LedTable<TProduct>): this {
    this.currentTable = table.clone();
    return this;
  }

  // -- Input ----------------------------------------------------------------

  /**
   * The most recent input report, or `null` if none has arrived yet or input
   * was not enabled.
   */
  public get lastInput(): InputReport<TProduct> | null {
    return this.lastReport;
  }

  /**
   * Whether a button is currently held.
   *
   * @throws {RangeError} if the index is outside 1-44.
   */
  public isPressed(button: number): boolean {
    return this.lastReport?.isPressed(button) ?? false;
  }

  // -- Lifecycle ------------------------------------------------------------

  /** Releases the device. Safe to call twice. */
  public async close(): Promise<void> {
    if (!this.opened) return;
    this.opened = false;

    this.reader?.stop();
    this.reader = null;

    await this.queue.drain();
    await this.writer.close();
  }

  private async start(): Promise<void> {
    await this.writer.open();
    this.opened = true;

    if (this.wantsInput) this.startInput();
  }

  private startInput(): void {
    const path = new HidrawLocator().find(this.station.vendorId, this.station.productId);
    if (path === null) {
      throw new DeviceNotFoundError(
        `no hidraw node for ${this.station.id.toString()} — input is unavailable`,
      );
    }

    const reader = new HidInputReader(path, this.station.product.input.reportSize);
    reader.on('report', (raw) => {
      this.handleReport(raw);
    });
    reader.on('error', (err) => {
      this.emit('error', err);
    });
    reader.start();
    this.reader = reader;
  }

  private handleReport(raw: Buffer): void {
    let report: InputReport<TProduct>;
    try {
      report = InputReport.parse(this.station.product, raw);
    } catch (err) {
      this.emit('error', err instanceof Error ? err : new Error(String(err)));
      return;
    }

    const previous = this.lastReport;
    this.lastReport = report;
    this.emit('report', report);

    // The first report seeds the baseline instead of firing events: some
    // controls are latched switches that sit permanently on, and would
    // otherwise all register as presses the moment input starts.
    if (!previous) return;

    this.emitButtonChanges(previous, report);
    this.emitAxisChanges(previous, report);

    if (previous.hat !== report.hat) {
      this.emit('hat', { hat: report.hat, direction: report.hatDirection() });
    }
  }

  private emitButtonChanges(previous: InputReport<TProduct>, current: InputReport<TProduct>): void {
    for (let button = 1; button <= this.station.product.input.buttonCount; button++) {
      const was = previous.isPressed(button);
      const now = current.isPressed(button);
      if (was !== now) this.emit('button', { button, pressed: now });
    }
  }

  private emitAxisChanges(previous: InputReport<TProduct>, current: InputReport<TProduct>): void {
    for (const axis of this.station.product.input.axisNames as readonly AxisNameOf<TProduct>[]) {
      const value = current.axis(axis);
      if (Math.abs(value - previous.axis(axis)) < this.axisThreshold) continue;
      this.emit('axis', { axis, value, normalized: current.axisNormalized(axis) });
    }
  }
}
