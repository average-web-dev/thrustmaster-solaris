/**
 * Writing LED packets over libusb.
 *
 * Interface 1 is vendor-class (0xff), so it is not a HID interface and never
 * becomes a hidraw node — it has to be claimed and written over raw USB. On
 * Linux nothing binds it, so the claim succeeds without detaching anything.
 */

import { TRANSFER_TIMEOUT_MS } from '../constants.js';
import type { LedSpec } from '../products/product.js';
import { DeviceNotFoundError, NotOpenError, PermissionDeniedError } from '../errors.js';
import { type UsbId } from '../usb-id.js';

/** The slice of the `usb` package this module depends on. */
interface UsbDeviceLike {
  open(): Promise<void>;
  close(): Promise<void>;
  claimInterface(interfaceNumber: number): Promise<void>;
  releaseInterface(interfaceNumber: number): Promise<void>;
  detachKernelDriver(interfaceNumber: number): Promise<void>;
  transferOut(endpointNumber: number, data: Uint8Array, timeout?: number): Promise<unknown>;
}

interface UsbModuleLike {
  usb: {
    findDeviceByIds(vendorId: number, productId: number): Promise<UsbDeviceLike | undefined>;
  };
}

const PERMISSION_PATTERN = /permission denied/i;

export const sleep = async (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

export class LedWriter {
  private device: UsbDeviceLike | null = null;
  private claimed = false;

  public constructor(
    private readonly id: UsbId,
    private readonly led: LedSpec,
  ) {}

  public get isOpen(): boolean {
    return this.device !== null;
  }

  /**
   * Claims the LED interface. Safe to call twice.
   *
   * @throws {DeviceNotFoundError} if the station is not connected.
   * @throws {PermissionDeniedError} if `/dev/bus/usb` is not writable — install
   *   the udev rule, see the README.
   */
  public async open(): Promise<void> {
    if (this.device) return;

    const device = await this.locate();
    await this.openDevice(device);

    // Nothing binds the vendor interface on Linux, but a stale claim left by a
    // previously crashed process is worth clearing.
    try {
      await device.detachKernelDriver(this.led.interfaceNumber);
    } catch {
      // expected: no driver was attached
    }

    await device.claimInterface(this.led.interfaceNumber);
    this.device = device;
    this.claimed = true;
  }

  /**
   * Sends packets back-to-back with the spacing the official software used.
   * Order matters: chunk A, chunk B, commit, commit.
   *
   * @throws {NotOpenError} if {@link open} has not been called.
   */
  public async send(packets: readonly Buffer[], gapMs?: number): Promise<void> {
    const device = this.device;
    if (!device) {
      throw new NotOpenError('LedWriter is not open — call open() first');
    }

    for (const [index, packet] of packets.entries()) {
      if (index > 0) await sleep(gapMs ?? this.led.packetGapMs);
      await device.transferOut(this.led.endpointOut, packet, TRANSFER_TIMEOUT_MS);
    }
  }

  /** Releases the interface. Safe to call twice, never throws. */
  public async close(): Promise<void> {
    const device = this.device;
    if (!device) return;

    this.device = null;
    try {
      if (this.claimed) await device.releaseInterface(this.led.interfaceNumber);
      await device.close();
    } catch {
      // shutting down anyway
    }
    this.claimed = false;
  }

  private async locate(): Promise<UsbDeviceLike> {
    // Imported lazily so that merely importing this library does not load a
    // native module in processes that only use the protocol layer.
    //
    // `usb` is CommonJS, so depending on how Node's interop resolves it the
    // named export may sit on the namespace or behind `default`.
    const imported = (await import('usb')) as unknown as UsbModuleLike | { default: UsbModuleLike };
    const { usb } = 'usb' in imported ? imported : imported.default;

    const device = await usb.findDeviceByIds(this.id.vendorId, this.id.productId);
    if (!device) {
      throw new DeviceNotFoundError(
        `no device ${this.id.toString()} found — is it plugged in?`,
      );
    }
    return device;
  }

  private async openDevice(device: UsbDeviceLike): Promise<void> {
    try {
      await device.open();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (PERMISSION_PATTERN.test(message)) {
        throw new PermissionDeniedError(
          `permission denied opening ${this.id.toString()}. ` +
            'Install the udev rule (see README), then reload it or replug the device.',
        );
      }
      throw err;
    }
  }
}
