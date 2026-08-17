/**
 * A named group of LED slots, e.g. the four LEDs behind the logo.
 *
 * Zones belong to a product, so this class names none of them itself. Get one
 * from the product: `product.zone('logo')`. Instances are interned per product,
 * so `product.zone('logo') === product.zone('logo')`.
 */
export class Zone {
  public constructor(
    public readonly name: string,
    public readonly slots: readonly number[],
  ) {
    Object.freeze(this);
  }

  /** How many physical LEDs this zone drives. */
  public get size(): number {
    return this.slots.length;
  }

  public toString(): string {
    return this.name;
  }

  public toJSON(): { name: string; slots: readonly number[] } {
    return { name: this.name, slots: this.slots };
  }
}
