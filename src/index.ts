/**
 * LED control and input for the Thrustmaster Solaris Base.
 *
 * See `docs/API.md` for usage and `docs/PROTOCOL.md` for the wire format.
 */

export { Device } from './device.js';
export type {
  DeviceOptions,
  DeviceEvents,
  ZoneColorMap,
  InlineStationOptions,
  ButtonEvent,
  AxisEvent,
  HatEvent,
} from './device.js';

export { Product, toProduct } from './products/product.js';
export type {
  ProductInput,
  ZoneNameOf,
  ZoneSizeOf,
  ZoneColorsOf,
  AxisNameOf,
  ZoneSlotMap,
  LedSpec,
  LedChunkSpec,
  InputSpec,
} from './products/product.js';
export { Solaris, SOLARIS, SOLARIS_ZONE_SLOTS, SOLARIS_AXIS_NAMES, SOLARIS_VENDOR_ID } from './products/solaris.js';
export type { SolarisZoneName, SolarisAxisName } from './products/solaris.js';

export { Station } from './station.js';
export type { StationOptions } from './station.js';

export { UsbId } from './usb-id.js';
export type { UsbIdInput } from './usb-id.js';

export { Color } from './color.js';
export type { ColorInput } from './color.js';

export { Zone } from './zone.js';

export { LedTable } from './led-table.js';
export type { PacketSequence } from './led-table.js';

export type { FixedLengthArray } from './tuple.js';

export { InputReport, HatDirection } from './input-report.js';

export { WriteQueue } from './write-queue.js';

export { LedWriter } from './transport/led-writer.js';
export { HidInputReader } from './transport/hid-input-reader.js';
export { HidrawLocator } from './transport/hidraw-locator.js';

export {
  SolarisError,
  DeviceNotFoundError,
  PermissionDeniedError,
  NotOpenError,
  InvalidColorError,
  UnknownZoneError,
  InvalidSlotError,
  ZoneSizeMismatchError,
  InvalidReportError,
} from './errors.js';

export * as constants from './constants.js';
