/**
 * The full colour state of one device's LEDs, plus its encoding to packets.
 *
 * The device exposes no way to read its current state and demands the entire
 * table on every write, so this object *is* the source of truth: mutate it, then
 * hand it to a writer.
 */

import { Color, type ColorInput } from './color.js';
import type { Zone } from './zone.js';
import type { LedChunkSpec, Product, ZoneColorsOf, ZoneNameOf } from './products/product.js';
import { InvalidSlotError, ZoneSizeMismatchError } from './errors.js';

/** The packets of one colour change, in the order they must be sent. */
export type PacketSequence = readonly Buffer[];

export class LedTable<TProduct extends Product = Product> {
  private readonly slots = new Map<number, Color>();

  public constructor(
    public readonly product: TProduct,
    fill: ColorInput = Color.BLACK,
  ) {
    this.setAll(fill);
  }

  /** Sets every slot to one colour. */
  public setAll(color: ColorInput): this {
    const resolved = Color.from(color);
    for (const slot of this.product.led.slots) this.slots.set(slot, resolved);
    return this;
  }

  /**
   * Sets a single slot by raw index.
   *
   * @throws {InvalidSlotError} if the product has no such slot.
   */
  public setSlot(slot: number, color: ColorInput): this {
    this.product.assertValidSlot(slot);
    this.slots.set(slot, Color.from(color));
    return this;
  }

  /**
   * Sets every slot of a zone to one colour.
   *
   * @throws {UnknownZoneError} if the product has no such zone.
   */
  public setZone(zone: Zone | ZoneNameOf<TProduct>, color: ColorInput): this {
    const resolved = Color.from(color);
    for (const slot of this.product.zone(zone).slots) this.slots.set(slot, resolved);
    return this;
  }

  /**
   * Paints a zone's LEDs individually, in slot order.
   *
   * The list must hold exactly one colour per LED — `logo` has four, so four
   * colours. Too few or too many is a type error when the zone is named, and a
   * thrown {@link ZoneSizeMismatchError} either way.
   *
   * @throws {UnknownZoneError} if the product has no such zone.
   * @throws {ZoneSizeMismatchError} if the count does not match the zone.
   */
  public setZoneColors<TZone extends ZoneNameOf<TProduct>>(
    zone: TZone,
    colors: ZoneColorsOf<TProduct, TZone>,
  ): this;
  /** The zone's size is not known statically here, so only the throw applies. */
  public setZoneColors(zone: Zone, colors: readonly ColorInput[]): this;
  public setZoneColors(zone: Zone | string, colors: readonly ColorInput[]): this {
    const resolved = this.product.zone(zone);

    if (colors.length !== resolved.slots.length) {
      throw new ZoneSizeMismatchError(
        `zone "${resolved.name}" has ${String(resolved.slots.length)} LEDs, ` +
          `got ${String(colors.length)} colours — pass one per LED`,
      );
    }

    for (const [index, slot] of resolved.slots.entries()) {
      // Guaranteed by the length check; noUncheckedIndexedAccess cannot see that.
      const color = colors[index] ?? Color.BLACK;
      this.slots.set(slot, Color.from(color));
    }
    return this;
  }

  /**
   * @throws {InvalidSlotError} if the product has no such slot.
   */
  public getSlot(slot: number): Color {
    const color = this.slots.get(slot);
    if (!color) {
      throw new InvalidSlotError(`product "${this.product.name}" has no slot ${String(slot)}`);
    }
    return color;
  }

  /**
   * A zone's colour, or `null` when its LEDs disagree — which happens after
   * {@link setZoneColors} with more than one distinct colour.
   */
  public getZone(zone: Zone | ZoneNameOf<TProduct>): Color | null {
    const { slots } = this.product.zone(zone);
    const first = slots[0];
    if (first === undefined) return null;

    const expected = this.getSlot(first);
    for (const slot of slots) {
      if (!this.getSlot(slot).equals(expected)) return null;
    }
    return expected;
  }

  /** The colours of a zone's LEDs, in slot order. */
  public getZoneColors(zone: Zone | ZoneNameOf<TProduct>): readonly Color[] {
    return this.product.zone(zone).slots.map((slot) => this.getSlot(slot));
  }

  /** The packets that write this table to the device, in send order. */
  public toPackets(): PacketSequence {
    const { chunks, commitStages } = this.product.led;
    return [
      ...chunks.map((chunk) => this.buildChunk(chunk)),
      ...commitStages.map((stage) => this.buildCommit(stage)),
    ];
  }

  public clone(): LedTable<TProduct> {
    const copy = new LedTable(this.product);
    for (const [slot, color] of this.slots) copy.slots.set(slot, color);
    return copy;
  }

  /** Cheap identity, used to skip writes that would change nothing. */
  public fingerprint(): string {
    return this.product.led.slots.map((slot) => this.getSlot(slot).toHex()).join('');
  }

  /** Compares colours only, so tables of different products may be compared. */
  public equals(other: LedTable): boolean {
    return this.fingerprint() === other.fingerprint();
  }

  /** Plain `slot -> "#rrggbb"` view, for logging and tests. */
  public toJSON(): Record<string, string> {
    return Object.fromEntries(
      this.product.led.slots.map((slot) => [String(slot), this.getSlot(slot).toHex()]),
    );
  }

  /**
   * One LED packet: the chunk header, then one 4-byte tuple per slot
   * (`red, green, blue, slotIndex`), zero-padded. RGB is plain, unswapped.
   */
  private buildChunk(chunk: LedChunkSpec): Buffer {
    const packet = Buffer.alloc(this.product.led.packetSize);
    Buffer.from(chunk.header).copy(packet, 0);

    let offset = chunk.header.length;
    for (const slot of chunk.slots) {
      const color = this.getSlot(slot);
      packet[offset++] = color.red;
      packet[offset++] = color.green;
      packet[offset++] = color.blue;
      packet[offset++] = slot;
    }
    return packet;
  }

  /** Commit payloads were all-zero in every capture; only the second byte varies. */
  private buildCommit(stage: number): Buffer {
    const packet = Buffer.alloc(this.product.led.packetSize);
    packet[0] = this.product.led.commitReportId;
    packet[1] = stage;
    return packet;
  }
}
