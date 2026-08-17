/**
 * Base class for a supported joystick.
 *
 * One subclass per product under `src/products/`. Everything specific to a
 * particular device lives there; the library itself only ever refers to
 * {@link Product}, so supporting another joystick means adding a file rather
 * than editing the library.
 *
 * A product is passed to {@link Device.open} and governs both behaviour and
 * types — zone names and axis names are read off the concrete subclass, so
 * `setZone` autocompletes with that product's zones.
 */

import { Zone } from '../zone.js';
import type { ColorInput } from '../color.js';
import type { FixedLengthArray } from '../tuple.js';
import { InvalidSlotError, UnknownZoneError } from '../errors.js';

export type ZoneSlotMap = Readonly<Record<string, readonly number[]>>;

/** One packet of an LED write: a fixed header, then the slots it carries. */
export interface LedChunkSpec {
  readonly header: readonly number[];
  readonly slots: readonly number[];
}

/** How this product's LEDs are addressed and written. */
export interface LedSpec {
  /** USB interface carrying LED packets. */
  readonly interfaceNumber: number;
  /** Interrupt OUT endpoint on that interface. */
  readonly endpointOut: number;
  readonly packetSize: number;
  /** Milliseconds between the packets of one write. */
  readonly packetGapMs: number;
  /** Every slot that physically exists, in canonical order. */
  readonly slots: readonly number[];
  /** Chunks sent before the commit packets, in order. */
  readonly chunks: readonly LedChunkSpec[];
  readonly commitReportId: number;
  /** Second byte of each commit packet, sent in this order. */
  readonly commitStages: readonly number[];
}

/** How this product's input reports are laid out. */
export interface InputSpec {
  /** USB interface carrying input. */
  readonly interfaceNumber: number;
  readonly reportSize: number;
  readonly reportId: number;
  readonly buttonCount: number;
  readonly buttonByteOffset: number;
  readonly hatOffset: number;
  readonly hatMask: number;
  /** Hat value meaning "not pressed in any direction". */
  readonly hatCentered: number;
  readonly axisOffset: number;
  readonly axisSize: number;
  /** Resting value of every axis. */
  readonly axisCenter: number;
  readonly axisMax: number;
  /** Axis order, fixed by the HID report descriptor. */
  readonly axisNames: readonly string[];
}

export abstract class Product {
  /** Human-readable product name, used in diagnostics. */
  public abstract readonly name: string;

  /** USB vendor id assumed when a device is identified by product id alone. */
  public abstract readonly defaultVendorId: number;

  /**
   * Named LED zones and the slot indices each covers.
   *
   * Slot numbering is a property of the hardware and generally does not follow
   * whatever is printed on the device, so it has to be captured per product
   * rather than derived. Declare it with `as const` so zone names stay literal
   * types.
   */
  public abstract readonly zones: ZoneSlotMap;

  public abstract readonly led: LedSpec;
  public abstract readonly input: InputSpec;

  /**
   * Built on first use, not in the constructor: `zones` is a subclass field and
   * is not assigned yet while the base constructor runs.
   */
  private zoneCache: ReadonlyMap<string, Zone> | null = null;

  /** Every zone name this product declares, in declaration order. */
  public zoneNames(): readonly string[] {
    return [...this.zoneRegistry().keys()];
  }

  /** Every zone, in declaration order. */
  public allZones(): readonly Zone[] {
    return [...this.zoneRegistry().values()];
  }

  public hasZone(name: string): boolean {
    return this.zoneRegistry().has(name);
  }

  /** The slots a zone covers, or `undefined` if this product has no such zone. */
  public slotsFor(name: string): readonly number[] | undefined {
    return this.zoneRegistry().get(name)?.slots;
  }

  /**
   * Resolves a zone name, or passes a {@link Zone} straight through.
   *
   * @throws {UnknownZoneError} if this product declares no such zone.
   */
  public zone(value: Zone | string): Zone {
    if (value instanceof Zone) return value;

    const found = this.zoneRegistry().get(value);
    if (!found) {
      throw new UnknownZoneError(
        `product "${this.name}" has no zone "${value}" — valid zones: ${this.zoneNames().join(', ')}`,
      );
    }
    return found;
  }

  /**
   * @throws {InvalidSlotError} if the slot does not exist on this product.
   */
  public assertValidSlot(slot: number): void {
    if (!this.led.slots.includes(slot)) {
      throw new InvalidSlotError(
        `product "${this.name}" has no slot ${String(slot)} — ` +
          `valid slots: ${this.led.slots.join(', ')}`,
      );
    }
  }

  public toString(): string {
    return this.name;
  }

  private zoneRegistry(): ReadonlyMap<string, Zone> {
    this.zoneCache ??= new Map(
      Object.entries(this.zones).map(([name, slots]) => [name, new Zone(name, slots)]),
    );
    return this.zoneCache;
  }
}

/** Anything accepted where a product is expected: an instance or its class. */
export type ProductInput<TProduct extends Product> = TProduct | (new () => TProduct);

/** The zone names a product declares, as a union of string literals. */
export type ZoneNameOf<TProduct extends Product> = Extract<keyof TProduct['zones'], string>;

/**
 * How many LEDs a zone drives, as a literal — `4` for Solaris' `logo`.
 *
 * Resolves to `number` for a product whose zones are not declared `as const`,
 * which downgrades the checks below to a plain array rather than failing.
 */
export type ZoneSizeOf<
  TProduct extends Product,
  TZone extends ZoneNameOf<TProduct>,
> = TProduct['zones'][TZone] extends { readonly length: infer TLength extends number }
  ? TLength
  : number;

/**
 * Exactly one colour per LED of a zone — a tuple of the zone's own length, so
 * passing too few or too many is a type error.
 */
export type ZoneColorsOf<
  TProduct extends Product,
  TZone extends ZoneNameOf<TProduct>,
> = FixedLengthArray<ColorInput, ZoneSizeOf<TProduct, TZone>>;

/** The axis names a product declares, as a union of string literals. */
export type AxisNameOf<TProduct extends Product> = TProduct['input']['axisNames'][number];

/** Normalises a class or an instance to an instance. */
export function toProduct<TProduct extends Product>(input: ProductInput<TProduct>): TProduct {
  return typeof input === 'function' ? new input() : input;
}
