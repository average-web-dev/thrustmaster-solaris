/**
 * A USB vendor/product pair, as an immutable value object.
 */

import {
  HEX_RADIX,
  USB_ID_DIGITS,
  USB_ID_MAX,
  USB_ID_PATTERN,
} from './constants.js';
import { DeviceNotFoundError } from './errors.js';

/**
 * Anything accepted where a USB id is expected:
 *
 * - a {@link UsbId}
 * - `"044f:042a"` — vendor and product, hex
 * - `0x042a` — product only; the vendor defaults to the product's own
 * - `{ vendorId, productId }`
 */
export type UsbIdInput = UsbId | string | number | { vendorId?: number; productId: number };

function isValidId(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= USB_ID_MAX;
}

export class UsbId {
  public constructor(
    public readonly vendorId: number,
    public readonly productId: number,
  ) {
    if (!isValidId(vendorId) || !isValidId(productId)) {
      throw new DeviceNotFoundError(
        `invalid USB id ${String(vendorId)}:${String(productId)} — ` +
          `both parts must be integers 0-0x${USB_ID_MAX.toString(HEX_RADIX)}`,
      );
    }
    Object.freeze(this);
  }

  /**
   * Parses `"044f:042a"`.
   *
   * @throws {DeviceNotFoundError} if the string is not `vendor:product` in hex.
   */
  public static parse(value: string): UsbId {
    const match = USB_ID_PATTERN.exec(value.trim());
    const vendor = match?.[1];
    const product = match?.[2];
    if (vendor === undefined || product === undefined) {
      throw new DeviceNotFoundError(
        `invalid USB id "${value}" — expected "vendor:product" in hex, e.g. "044f:042a"`,
      );
    }
    return new UsbId(parseInt(vendor, HEX_RADIX), parseInt(product, HEX_RADIX));
  }

  /**
   * Normalises any accepted form.
   *
   * @throws {DeviceNotFoundError} if the value cannot be read as a USB id.
   */
  public static from(input: UsbIdInput, defaultVendorId: number): UsbId {
    if (input instanceof UsbId) return input;
    if (typeof input === 'string') return UsbId.parse(input);
    if (typeof input === 'number') return new UsbId(defaultVendorId, input);
    return new UsbId(input.vendorId ?? defaultVendorId, input.productId);
  }

  public equals(other: UsbId): boolean {
    return this.vendorId === other.vendorId && this.productId === other.productId;
  }

  /** `044f:042a` */
  public toString(): string {
    const format = (value: number): string =>
      value.toString(HEX_RADIX).padStart(USB_ID_DIGITS, '0');
    return `${format(this.vendorId)}:${format(this.productId)}`;
  }

  public toJSON(): string {
    return this.toString();
  }
}
