/**
 * Thrustmaster Solaris Base.
 *
 * Every value specific to this joystick. See `docs/PROTOCOL.md` for where these
 * numbers come from and `src/products/product.ts` for the contract.
 */

import { Product, type InputSpec, type LedSpec } from './product.js';

/** Thrustmaster's USB vendor id. */
export const SOLARIS_VENDOR_ID = 0x044f;

/**
 * Named zones and the slots they cover. Captured empirically per zone; the
 * numbering does not follow the labels printed on the device (Button 5 is slot
 * 0x12, Button 6 is 0x11, Button 7 is 0x13), so none of it can be derived.
 *
 * Slot 0x10 appears under `ring`. It is *also* HandleRing's slot in a separate
 * report variant this library does not implement — see `docs/PROTOCOL.md`.
 */
export const SOLARIS_ZONE_SLOTS = {
  logo: [0x01, 0x02, 0x03, 0x04],
  ring: [0x06, 0x07, 0x0c, 0x0d, 0x0e, 0x10],
  button5: [0x12],
  button6: [0x11],
  button7: [0x13],
  button8: [0x05],
  button16: [0x09],
  button17: [0x08],
  button18: [0x0a],
  button19: [0x0b],
} as const;

export type SolarisZoneName = keyof typeof SOLARIS_ZONE_SLOTS;

/** Axis order is fixed by the HID report descriptor. */
export const SOLARIS_AXIS_NAMES = ['x', 'y', 'z', 'rz', 'ry', 'rx', 'slider', 'dial'] as const;

export type SolarisAxisName = (typeof SOLARIS_AXIS_NAMES)[number];

/**
 * The LED interface is vendor-class (0xff), so it is *not* a HID interface and
 * never appears as a hidraw/HID device on any OS — it must be driven over raw
 * USB. The chunk headers were byte-identical in every capture regardless of what
 * changed, so they are constants rather than something to compute.
 *
 * Slot 0x0f is absent: no capture references it and the chunks skip over it.
 * Chunk B deliberately repeats slots 0x05-0x0e from chunk A — the device expects
 * the whole table on every write, overlap included.
 */
const SOLARIS_LED: LedSpec = {
  interfaceNumber: 1,
  endpointOut: 0x02,
  packetSize: 64,
  packetGapMs: 4,
  slots: [
    0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08, 0x09, 0x0a, 0x0b, 0x0c, 0x0d, 0x0e, 0x10,
    0x11, 0x12, 0x13,
  ],
  chunks: [
    {
      header: [0x01, 0x08, 0x0f, 0xff, 0x00],
      slots: [0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08, 0x09, 0x0a, 0x0b, 0x0c, 0x0d, 0x0e],
    },
    {
      header: [0x01, 0x08, 0x05, 0xff, 0x0f],
      slots: [0x10, 0x11, 0x12, 0x13, 0x05, 0x06, 0x07, 0x08, 0x09, 0x0a, 0x0b, 0x0c, 0x0d, 0x0e],
    },
  ],
  commitReportId: 0x02,
  commitStages: [0x08, 0x88],
};

/**
 * ```
 *   byte  0      report id, always 0x01
 *   byte  1-5    buttons 1-40, one bit each, LSB first
 *   byte  6      low nibble: buttons 41-44; high nibble: padding
 *   byte  7-11   padding
 *   byte 12      hat switch, 0-7 clockwise from north, 8 = centred
 *   byte 13-28   8 axes, uint16 little-endian, centre 0x8000
 *   byte 29-63   constant zero
 * ```
 */
const SOLARIS_INPUT: InputSpec = {
  interfaceNumber: 0,
  reportSize: 64,
  reportId: 0x01,
  buttonCount: 44,
  buttonByteOffset: 1,
  hatOffset: 12,
  hatMask: 0x0f,
  hatCentered: 8,
  axisOffset: 13,
  axisSize: 2,
  axisCenter: 0x8000,
  axisMax: 0xffff,
  axisNames: SOLARIS_AXIS_NAMES,
};

export class Solaris extends Product {
  public readonly name = 'Solaris';
  public readonly defaultVendorId = SOLARIS_VENDOR_ID;
  public readonly zones = SOLARIS_ZONE_SLOTS;
  public readonly led = SOLARIS_LED;
  public readonly input = { ...SOLARIS_INPUT, axisNames: SOLARIS_AXIS_NAMES };
}

/** Shared instance. A product carries no per-device state. */
export const SOLARIS = new Solaris();
