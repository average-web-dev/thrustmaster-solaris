/**
 * Error hierarchy. Every failure this library raises is a {@link SolarisError},
 * so callers can catch the whole family or discriminate on the subclass.
 */

export abstract class SolarisError extends Error {
  protected constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}

/** No station with the requested vendor/product id is connected. */
export class DeviceNotFoundError extends SolarisError {
  public constructor(message: string) {
    super(message);
  }
}

/** The device exists but the process may not open it — usually a missing udev rule. */
export class PermissionDeniedError extends SolarisError {
  public constructor(message: string) {
    super(message);
  }
}

/** A method needing an open connection was called before `open()` or after `close()`. */
export class NotOpenError extends SolarisError {
  public constructor(message: string) {
    super(message);
  }
}

/** A colour could not be interpreted. */
export class InvalidColorError extends SolarisError {
  public constructor(message: string) {
    super(message);
  }
}

/** A zone name is not one of the known zones. */
export class UnknownZoneError extends SolarisError {
  public constructor(message: string) {
    super(message);
  }
}

/** A slot index does not exist on the device. */
export class InvalidSlotError extends SolarisError {
  public constructor(message: string) {
    super(message);
  }
}

/**
 * A per-LED colour list did not match the zone's LED count.
 *
 * Painting a zone LED-by-LED is all-or-nothing: a short list would silently
 * leave some LEDs on their previous colour, which reads as a bug at the call
 * site rather than at the mistake.
 */
export class ZoneSizeMismatchError extends SolarisError {
  public constructor(message: string) {
    super(message);
  }
}

/** An input report was malformed — wrong length, or not the expected report id. */
export class InvalidReportError extends SolarisError {
  public constructor(message: string) {
    super(message);
  }
}
