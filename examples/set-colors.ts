/**
 * Setting LED colours: the three ways, then back to baseline.
 *
 *   npm run build && node examples/set-colors.ts
 */

import { Color, Device, Station } from '../dist/index.js';

const HOLD_MS = 3000;

async function main(): Promise<void> {
  // Describe the device you own — USB id and the colour its LEDs rest at.
  // Nothing about a particular unit is built into the library.
  const station = new Station('044f:042a', '#9bff37', { name: 'right' });

  const device = await Device.open(station);
  console.log(`opened ${device.station.name} (${device.station.id.toString()})`);

  // One write for the lot. A zone takes one colour for all of its LEDs, or one
  // colour each — logo has four LEDs, so four colours. The count is checked at
  // compile time and at runtime.
  await device.apply({
    button5: '#ff0000',
    button6: [0, 255, 0],
    logo: ['#ff0000', '#ffaa00', '#00ff88', '#0088ff'],
  });
  console.log('zones applied');

  // Staging is separate from writing: set as much as you like, commit once.
  // rainbow(6) is typed as six colours, which is exactly what ring wants.
  device.setZoneColors('ring', Color.rainbow(6)).setZone('button7', '#ffffff');
  await device.commit();
  console.log('ring painted per LED');

  await new Promise((resolve) => setTimeout(resolve, HOLD_MS));

  // Every LED back to station.baseline.
  await device.reset();
  console.log('reset to baseline');

  await device.close();
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
