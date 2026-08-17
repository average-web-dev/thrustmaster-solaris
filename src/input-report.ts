/**
 * Decoding of the joystick interface's input reports.
 */

import type { AxisNameOf, Product } from './products/product.js';
import { InvalidReportError } from './errors.js';

const BITS_PER_BYTE = 8;

/** Hat switch position, clockwise from north. */
export enum HatDirection {
  North = 'north',
  NorthEast = 'northEast',
  East = 'east',
  SouthEast = 'southEast',
  South = 'south',
  SouthWest = 'southWest',
  West = 'west',
  NorthWest = 'northWest',
  Centered = 'centered',
}

const HAT_DIRECTIONS: readonly HatDirection[] = [
  HatDirection.North,
  HatDirection.NorthEast,
  HatDirection.East,
  HatDirection.SouthEast,
  HatDirection.South,
  HatDirection.SouthWest,
  HatDirection.West,
  HatDirection.NorthWest,
];

/**
 * One decoded input report. The layout comes from the product — see that
 * product's `input` spec.
 */
export class InputReport<TProduct extends Product = Product> {
  private constructor(
    public readonly product: TProduct,
    private readonly buttonStates: readonly boolean[],
    private readonly axisValues: ReadonlyMap<string, number>,
    public readonly hat: number,
  ) {
    Object.freeze(this);
  }

  /**
   * @throws {InvalidReportError} if the buffer is not the size the product declares.
   */
  public static parse<TProduct extends Product>(
    product: TProduct,
    report: Buffer,
  ): InputReport<TProduct> {
    const spec = product.input;
    if (report.length !== spec.reportSize) {
      throw new InvalidReportError(
        `input report must be ${String(spec.reportSize)} bytes, got ${String(report.length)}`,
      );
    }

    const buttons: boolean[] = new Array<boolean>(spec.buttonCount);
    for (let index = 0; index < spec.buttonCount; index++) {
      const byte = report[spec.buttonByteOffset + Math.floor(index / BITS_PER_BYTE)] ?? 0;
      buttons[index] = ((byte >> index % BITS_PER_BYTE) & 1) === 1;
    }

    const axes = new Map<string, number>();
    spec.axisNames.forEach((name, index) => {
      axes.set(name, report.readUInt16LE(spec.axisOffset + index * spec.axisSize));
    });

    return new InputReport(
      product,
      buttons,
      axes,
      (report[spec.hatOffset] ?? spec.hatCentered) & spec.hatMask,
    );
  }

  /**
   * Whether a button is held. Buttons are numbered from 1, matching the device.
   *
   * @throws {RangeError} if the index is outside the product's button range.
   */
  public isPressed(button: number): boolean {
    const { buttonCount } = this.product.input;
    if (!Number.isInteger(button) || button < 1 || button > buttonCount) {
      throw new RangeError(`button must be 1-${String(buttonCount)}, got ${String(button)}`);
    }
    return this.buttonStates[button - 1] ?? false;
  }

  /** Indices (1-based) of every currently held button. */
  public pressedButtons(): readonly number[] {
    const pressed: number[] = [];
    for (const [index, held] of this.buttonStates.entries()) {
      if (held) pressed.push(index + 1);
    }
    return pressed;
  }

  /** Raw axis value, resting at the product's axis centre. */
  public axis(name: AxisNameOf<TProduct>): number {
    return this.axisValues.get(name) ?? this.product.input.axisCenter;
  }

  /** Axis position as -1..1, with 0 at rest. */
  public axisNormalized(name: AxisNameOf<TProduct>): number {
    const { axisCenter } = this.product.input;
    return (this.axis(name) - axisCenter) / axisCenter;
  }

  /** Every axis at once, raw. */
  public axes(): ReadonlyMap<string, number> {
    return this.axisValues;
  }

  public hatDirection(): HatDirection {
    return HAT_DIRECTIONS[this.hat] ?? HatDirection.Centered;
  }

  public toJSON(): {
    buttons: readonly number[];
    axes: Record<string, number>;
    hat: HatDirection;
  } {
    return {
      buttons: this.pressedButtons(),
      axes: Object.fromEntries(this.axisValues),
      hat: this.hatDirection(),
    };
  }
}
