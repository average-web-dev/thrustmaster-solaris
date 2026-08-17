/**
 * Library-wide constants that belong to no particular product.
 *
 * Everything device-specific — slot inventory, chunk headers and orders, commit
 * bytes, interface and endpoint numbers, input report layout, vendor id — lives
 * on the {@link Product} subclass instead. See `src/products/solaris.ts`.
 */

// ---------------------------------------------------------------------------
// USB ids
// ---------------------------------------------------------------------------

/** `044f:042a` — the string form accepted when identifying a device. */
export const USB_ID_PATTERN = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i;
export const USB_ID_DIGITS = 4;
export const USB_ID_MAX = 0xffff;

/** Timeout for a single USB transfer. */
export const TRANSFER_TIMEOUT_MS = 1000;

// ---------------------------------------------------------------------------
// Colour
// ---------------------------------------------------------------------------

export const COLOR_CHANNEL_MIN = 0;
export const COLOR_CHANNEL_MAX = 255;
export const HEX_COLOR_PATTERN = /^#?([0-9a-f]{6})$/i;
export const HEX_RADIX = 16;
export const HEX_DIGITS_PER_CHANNEL = 2;
export const RED_SHIFT = 16;
export const GREEN_SHIFT = 8;
export const BYTE_MASK = 0xff;
export const RGB_CHANNEL_COUNT = 3;

export const DEGREES_PER_TURN = 360;
export const HSV_SECTOR_SIZE = 60;
/** The `% 2` that folds an HSV sector back on itself when computing chroma. */
export const HSV_SECTOR_FOLD = 2;

// ---------------------------------------------------------------------------
// Host paths (Linux)
// ---------------------------------------------------------------------------

export const HIDRAW_CLASS_DIR = '/sys/class/hidraw';
export const DEV_DIR = '/dev';
export const UEVENT_FILE = 'uevent';
export const DEVICE_LINK = 'device';

/** `HID_ID=0003:0000044F:0000042A` — bus:vendor:product, hex, upper case. */
export const HID_ID_PATTERN = /^HID_ID=(.+)$/m;
export const HID_ID_DIGITS = 8;

// ---------------------------------------------------------------------------
// Write behaviour
// ---------------------------------------------------------------------------

/**
 * Floor on how often the LED table may be written.
 *
 * The commit packets appear to persist into the device's stored profile, which
 * is likely flash. Whether it truly is flash is unconfirmed — see the open
 * questions in `docs/PROTOCOL.md` — so writes are rate limited by default.
 */
export const DEFAULT_MIN_WRITE_INTERVAL_MS = 100;

/** Axis movement below this is not reported, to avoid a flood from sensor noise. */
export const DEFAULT_AXIS_THRESHOLD = 512;
