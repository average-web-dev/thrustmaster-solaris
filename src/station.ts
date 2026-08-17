/**
 * A device the library can talk to.
 *
 * Nothing about a particular unit is baked into this library. You describe the
 * device you own — which product it is, its USB id, and the colour its LEDs sit
 * at when idle:
 *
 * ```ts
 * const station = new Station('044f:042a', '#9bff37');
 * const other   = new Station(0x0422, [234, 112, 4], { name: 'left' });
 * ```
 *
 * The product defaults to {@link Solaris}. Pass another one — the class or an
 * instance — to describe a different joystick:
 *
 * ```ts
 * new Station(0x1234, '#000000', { product: Warthog });
 * ```
 */

import { Color, type ColorInput } from './color.js';
import { UsbId, type UsbIdInput } from './usb-id.js';
import { toProduct, type Product, type ProductInput } from './products/product.js';
import { Solaris } from './products/solaris.js';

export interface StationOptions<TProduct extends Product = Solaris> {
  /** Label used in `toString()` and diagnostics. Defaults to the USB id. */
  readonly name?: string;
  /** Which joystick this is. Defaults to {@link Solaris}. */
  readonly product?: ProductInput<TProduct>;
}

export class Station<TProduct extends Product = Solaris> {
  public readonly id: UsbId;

  /** Which joystick this is — governs zones, packet layout and report layout. */
  public readonly product: TProduct;

  /**
   * Colour this device's LEDs rest at.
   *
   * Because the protocol has no way to read the current table back, every write
   * sends the whole table — so this is what any LED you are not explicitly
   * setting will become.
   */
  public readonly baseline: Color;

  public readonly name: string;

  /**
   * @param id - `"044f:042a"`, a product id, or `{ vendorId, productId }`
   * @param baseline - the device's idle colour, `"#rrggbb"` or `[r, g, b]`
   *
   * @throws {DeviceNotFoundError} if the USB id is malformed.
   * @throws {InvalidColorError} if the baseline colour is malformed.
   */
  public constructor(
    id: UsbIdInput,
    baseline: ColorInput,
    options: StationOptions<TProduct> = {},
  ) {
    this.product = toProduct(options.product ?? (new Solaris() as unknown as TProduct));
    this.id = UsbId.from(id, this.product.defaultVendorId);
    this.baseline = Color.from(baseline);
    this.name = options.name ?? this.id.toString();
    Object.freeze(this);
  }

  public get vendorId(): number {
    return this.id.vendorId;
  }

  public get productId(): number {
    return this.id.productId;
  }

  public toString(): string {
    return this.name;
  }

  public toJSON(): { name: string; id: string; product: string; baseline: string } {
    return {
      name: this.name,
      id: this.id.toString(),
      product: this.product.name,
      baseline: this.baseline.toHex(),
    };
  }
}
