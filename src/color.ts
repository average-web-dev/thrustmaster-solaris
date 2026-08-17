/**
 * Colour as an immutable value object.
 */

import {
  BYTE_MASK,
  COLOR_CHANNEL_MAX,
  COLOR_CHANNEL_MIN,
  DEGREES_PER_TURN,
  GREEN_SHIFT,
  HEX_COLOR_PATTERN,
  HEX_DIGITS_PER_CHANNEL,
  HEX_RADIX,
  HSV_SECTOR_FOLD,
  HSV_SECTOR_SIZE,
  RED_SHIFT,
  RGB_CHANNEL_COUNT,
} from './constants.js';
import { InvalidColorError } from './errors.js';
import type { FixedLengthArray } from './tuple.js';

/** Anything accepted where a colour is expected. */
export type ColorInput = Color | string | readonly [number, number, number] | { r: number; g: number; b: number };

function isChannel(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= COLOR_CHANNEL_MIN &&
    value <= COLOR_CHANNEL_MAX
  );
}

export class Color {
  public static readonly BLACK = new Color(0, 0, 0);
  public static readonly WHITE = new Color(COLOR_CHANNEL_MAX, COLOR_CHANNEL_MAX, COLOR_CHANNEL_MAX);

  private constructor(
    public readonly red: number,
    public readonly green: number,
    public readonly blue: number,
  ) {
    Object.freeze(this);
  }

  /**
   * Builds a colour from separate channels.
   *
   * @throws {InvalidColorError} if any channel is not an integer 0-255.
   */
  public static fromRgb(red: number, green: number, blue: number): Color {
    if (!isChannel(red) || !isChannel(green) || !isChannel(blue)) {
      throw new InvalidColorError(
        `invalid colour [${String(red)}, ${String(green)}, ${String(blue)}] — ` +
          `each channel must be an integer ${String(COLOR_CHANNEL_MIN)}-${String(COLOR_CHANNEL_MAX)}`,
      );
    }
    return new Color(red, green, blue);
  }

  /**
   * Parses `#rrggbb` or `rrggbb`, case insensitive.
   *
   * @throws {InvalidColorError} if the string is not a six-digit hex colour.
   */
  public static fromHex(hex: string): Color {
    const match = HEX_COLOR_PATTERN.exec(hex.trim());
    const digits = match?.[1];
    if (digits === undefined) {
      throw new InvalidColorError(`invalid colour "${hex}" — expected "#rrggbb"`);
    }
    const value = parseInt(digits, HEX_RADIX);
    return new Color(
      (value >> RED_SHIFT) & BYTE_MASK,
      (value >> GREEN_SHIFT) & BYTE_MASK,
      value & BYTE_MASK,
    );
  }

  /**
   * Builds a colour from hue/saturation/value.
   *
   * @param hue - degrees, wrapped into 0-360
   * @param saturation - 0-1
   * @param value - 0-1
   */
  public static fromHsv(hue: number, saturation: number, value: number): Color {
    const wrapped = ((hue % DEGREES_PER_TURN) + DEGREES_PER_TURN) % DEGREES_PER_TURN;
    const chroma = value * saturation;
    const second =
      chroma * (1 - Math.abs(((wrapped / HSV_SECTOR_SIZE) % HSV_SECTOR_FOLD) - 1));
    const floor = value - chroma;

    const sector = Math.floor(wrapped / HSV_SECTOR_SIZE);
    const table: readonly (readonly [number, number, number])[] = [
      [chroma, second, 0],
      [second, chroma, 0],
      [0, chroma, second],
      [0, second, chroma],
      [second, 0, chroma],
      [chroma, 0, second],
    ];
    const picked = table[sector] ?? table[0];
    /* istanbul ignore next -- sector is always 0-5 by construction */
    if (picked === undefined) {
      throw new InvalidColorError(`hue ${String(hue)} produced no colour`);
    }

    const toChannel = (channel: number): number =>
      Math.round((channel + floor) * COLOR_CHANNEL_MAX);
    return new Color(toChannel(picked[0]), toChannel(picked[1]), toChannel(picked[2]));
  }

  /**
   * Normalises any accepted colour form.
   *
   * @throws {InvalidColorError} if the value is not a valid colour.
   */
  public static from(input: ColorInput): Color {
    if (input instanceof Color) return input;
    if (typeof input === 'string') return Color.fromHex(input);

    if (Array.isArray(input)) {
      const channels = input as readonly unknown[];
      const [red, green, blue] = channels;
      if (channels.length !== RGB_CHANNEL_COUNT || !isChannel(red) || !isChannel(green) || !isChannel(blue)) {
        throw new InvalidColorError(
          `invalid colour ${JSON.stringify(input)} — expected [r, g, b] with 0-255`,
        );
      }
      return new Color(red, green, blue);
    }

    const { r, g, b } = input as { r: unknown; g: unknown; b: unknown };
    if (!isChannel(r) || !isChannel(g) || !isChannel(b)) {
      throw new InvalidColorError(
        `invalid colour ${JSON.stringify(input)} — expected {r, g, b} with 0-255`,
      );
    }
    return new Color(r, g, b);
  }

  /**
   * `count` evenly spaced hues — handy for giving a group of LEDs visibly
   * distinct colours.
   *
   * A literal `count` yields a tuple of that length, so `rainbow(6)` satisfies a
   * six-LED zone without a cast.
   *
   * @throws {RangeError} if `count` is not a positive integer.
   */
  public static rainbow<TCount extends number>(count: TCount): FixedLengthArray<Color, TCount> {
    if (!Number.isInteger(count) || count < 1) {
      throw new RangeError(`rainbow(count): count must be a positive integer, got ${String(count)}`);
    }
    const colors = Array.from({ length: count }, (_unused, index) =>
      Color.fromHsv((index * DEGREES_PER_TURN) / count, 1, 1),
    );
    // The length is guaranteed by construction; the tuple shape is not inferable.
    return colors as unknown as FixedLengthArray<Color, TCount>;
  }

  /** `#rrggbb`, lower case. */
  public toHex(): string {
    return `#${[this.red, this.green, this.blue]
      .map((channel) => channel.toString(HEX_RADIX).padStart(HEX_DIGITS_PER_CHANNEL, '0'))
      .join('')}`;
  }

  public equals(other: Color): boolean {
    return this.red === other.red && this.green === other.green && this.blue === other.blue;
  }

  public toString(): string {
    return this.toHex();
  }

  public toJSON(): string {
    return this.toHex();
  }
}
