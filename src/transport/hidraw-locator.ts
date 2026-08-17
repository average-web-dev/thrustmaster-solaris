/**
 * Finding the hidraw node that belongs to a given USB device.
 */

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  DEV_DIR,
  HEX_RADIX,
  DEVICE_LINK,
  HID_ID_DIGITS,
  HID_ID_PATTERN,
  HIDRAW_CLASS_DIR,
  UEVENT_FILE,
} from '../constants.js';

/**
 * Resolves `/dev/hidrawN` by vendor and product id.
 *
 * Resolving by id rather than a fixed path matters: hidraw numbering shifts on
 * every replug, and `/dev/input/by-id/` is useless here because both stations
 * report the same product name and the same serial (`000000000000`), so their
 * symlinks collide and only one station is reachable that way.
 */
export class HidrawLocator {
  public constructor(private readonly classDir: string = HIDRAW_CLASS_DIR) {}

  /**
   * @returns the device path, or `null` if no matching node exists.
   */
  public find(vendorId: number, productId: number): string | null {
    const suffix = HidrawLocator.idSuffix(vendorId, productId);

    for (const name of this.listNodes()) {
      const uevent = this.readUevent(name);
      if (uevent === null) continue;

      const hidId = HID_ID_PATTERN.exec(uevent)?.[1]?.trim();
      if (hidId?.endsWith(suffix) === true) {
        return join(DEV_DIR, name);
      }
    }
    return null;
  }

  /** `:0000044F:0000042A` — the vendor/product tail of a `HID_ID` line. */
  private static idSuffix(vendorId: number, productId: number): string {
    const format = (value: number): string =>
      value.toString(HEX_RADIX).toUpperCase().padStart(HID_ID_DIGITS, '0');
    return `:${format(vendorId)}:${format(productId)}`;
  }

  private listNodes(): readonly string[] {
    try {
      return readdirSync(this.classDir);
    } catch {
      return []; // no hidraw subsystem at all
    }
  }

  private readUevent(node: string): string | null {
    try {
      return readFileSync(join(this.classDir, node, DEVICE_LINK, UEVENT_FILE), 'utf8');
    } catch {
      return null; // node vanished between readdir and read, or is not readable
    }
  }
}
