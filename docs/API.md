# API reference

TypeScript, ESM, Node ≥ 20, Linux. For the wire format see [PROTOCOL.md](PROTOCOL.md).

```ts
import { Device, Station, Color, Zone } from 'thrustmaster-solaris';
```

---

## Quick start

```ts
// short form — no Station needed
const device = await Device.open('044f:042a', { baseline: '#9bff37' });

await device.apply({ button5: '#ff0000', logo: '#0000ff' });

await device.reset();
await device.close();
```

---

## `Station`

Describes a device you own. **Nothing about a specific unit is built into this
library** — you supply the USB id and the colour the LEDs sit at when idle.

```ts
new Station(id, baseline, options?)
```

| Parameter | Type | |
|---|---|---|
| `id` | `UsbIdInput` | `'044f:042a'`, `0x042a` (vendor defaults to the product's), or `{ vendorId, productId }` |
| `baseline` | `ColorInput` | The device's idle colour |
| `options.name` | `string` | Label for logs. Defaults to the USB id |
| `options.product` | `Product` or its class | Which joystick. Defaults to `Solaris` |

```ts
new Station('044f:042a', '#9bff37');
new Station(0x0422, [234, 112, 4], { name: 'left' });
new Station({ vendorId: 0x044f, productId: 0x042a }, Color.fromHex('#9bff37'));
```

### Why the baseline matters

The device demands the **entire LED table on every write** and offers no way to
read the current one back. So every write sets the LEDs you did not specify — and
the baseline is what they become.

If your unit has custom colours stored, the first write flattens them. Pass the
baseline that matches your unit.

| Property | Type | |
|---|---|---|
| `id` | `UsbId` | |
| `vendorId` / `productId` | `number` | |
| `baseline` | `Color` | |
| `name` | `string` | |

---

## `Device`

One connected device. Extends `EventEmitter`.

### `Device.open(target, options?): Promise<Device>`

`target` is either a `Station` or a bare USB id.

```ts
await Device.open('044f:042a', { baseline: '#9bff37' });   // short form
await Device.open(0x042a, { name: 'right' });
await Device.open(station);                                 // explicit
```

| Option | Type | Default | |
|---|---|---|---|
| `input` | `boolean` | `false` | Also read buttons/axes. Needs read access to the hidraw node |
| `minWriteIntervalMs` | `number` | `100` | Floor on how often the table is written |
| `axisThreshold` | `number` | `512` | Axis movement below this is not reported |

With a bare USB id, two more are accepted — the fields a `Station` would carry:

| Option | Type | Default | |
|---|---|---|---|
| `baseline` | `ColorInput` | `#000000` | The device's idle colour |
| `name` | `string` | the USB id | Label for diagnostics |
| `product` | `Product` or its class | `Solaris` | Which joystick |

**Without a `baseline`, every LED you do not set goes dark on the first write.**
Pass the colour your unit actually rests at if you want to leave its other LEDs
alone. The `Station` constructor requires it for that reason; only the short form
defaults.

Throws `DeviceNotFoundError` if the device is absent, `PermissionDeniedError` if
`/dev/bus/usb` is not writable — see the udev rule in the README.

### Setting colours

Setters **stage** a change; `commit()` writes it. This is deliberate: one write
is four USB packets plus a probable flash commit, so batching several changes
into one commit costs one device write instead of several.

| Method | |
|---|---|
| `setZone(zone, color)` | Every LED of a zone |
| `setZoneColors(zone, colors[])` | One colour per LED, in slot order — count must match exactly |
| `setSlot(slot, color)` | A single raw slot |
| `setAll(color)` | Every LED |
| `setTable(table)` | Replace the staged table wholesale |

All return `this`, so they chain. All accept a `Zone` or a zone name string.

```ts
device.setZone('button5', '#ff0000').setZone(product.zone('logo'), [0, 0, 255]);
await device.commit();
```

### `commit(): Promise<boolean>`

Writes the staged table. Resolves `true` if a write reached the device, `false`
if it was skipped as redundant.

Writes are serialised and rate limited, so it is safe to call from an event
handler without worrying about interleaving.

Throws `NotOpenError` if the device is closed.

### `apply(colors): Promise<boolean>`

Stage several zones and commit, in one call — the common case. Each zone takes
either one colour for all of its LEDs, or exactly one colour per LED.

```ts
await device.apply({
  button5: '#ff0000',                                      // one colour
  logo: ['#ff0000', '#ffaa00', '#00ff88', '#0088ff'],      // logo has 4 LEDs
  ring: Color.rainbow(6),                                  // ring has 6
});
```

### Per-LED colour counts are checked

A per-LED list must hold exactly one colour per LED. Too few or too many is a
**type error** when the zone is named literally, and throws
`ZoneSizeMismatchError` at runtime either way — a short list would otherwise
leave some LEDs on their old colour and read as a bug at the wrong place.

```ts
device.setZoneColors('logo', ['#f00', '#0f0']);   // type error: needs 4
Color.rainbow(6)                                   // typed as 6 colours
```

The count comes from the product's zone map, so it only works when that map is
declared `as const` — as `SOLARIS_ZONE_SLOTS` is. Without it, the type check
degrades to a plain array and only the runtime throw applies.

One ambiguity worth knowing: `[r, g, b]` is itself a valid colour, so an array of
exactly three numbers is read as one RGB triple, not three colours. No Solaris
zone has three LEDs, so it does not bite here; for a three-LED zone elsewhere,
pass hex strings or `Color` values to paint individually.

### `reset(): Promise<boolean>`

Every LED back to `station.baseline`, then commit. Use this after a crash left
the device in an odd state.

### `close(): Promise<void>`

Drains pending writes and releases the device. Safe to call twice.

Note: closing does **not** reset the LEDs. Whatever was last written stays on the
device, because nothing else rewrites the table. Call `reset()` first if you want
a clean exit.

### Properties

| | Type | |
|---|---|---|
| `station` | `Station` | |
| `isOpen` | `boolean` | |
| `table` | `LedTable` | The staged state. Mutating it directly is fine; `commit()` after |
| `lastInput` | `InputReport \| null` | Most recent report, or `null` |

`isPressed(button: number): boolean` — 1-44 for Solaris. `false` when input is disabled.

### Events

Only fire when opened with `input: true`.

| Event | Payload | |
|---|---|---|
| `button` | `{ button, pressed }` | On change only |
| `axis` | `{ axis, value, normalized }` | Beyond `axisThreshold` |
| `hat` | `{ hat, direction }` | On change only |
| `report` | `InputReport` | Every report, ~6/s at rest |
| `error` | `Error` | Read errors |

```ts
device.on('button', (e) => {
  if (e.pressed) console.log(`button ${e.button} down`);
});
```

The **first report seeds state without firing events**. At least one control is a
latched toggle switch that sits permanently on; without seeding it would register
as a press the moment you start.

---

## `Color`

Immutable value object. Construct via the statics — the constructor is private.

| | |
|---|---|
| `Color.fromHex('#ff0000')` | `#rrggbb` or `rrggbb`, case insensitive |
| `Color.fromRgb(255, 0, 0)` | Channels 0-255 |
| `Color.fromHsv(0, 1, 1)` | Hue in degrees (wrapped), saturation and value 0-1 |
| `Color.from(input)` | Any `ColorInput` |
| `Color.rainbow(n)` | `n` evenly spaced hues; a literal `n` yields a tuple of that length |
| `Color.BLACK` / `Color.WHITE` | |

Instance: `red`, `green`, `blue`, `toHex()`, `equals(other)`, `toString()`.

`ColorInput` = `Color | '#rrggbb' | [r, g, b] | { r, g, b }` — accepted anywhere a
colour is expected.

```ts
device.setZoneColors('ring', Color.rainbow(6));
```

---

## `Product`

Abstract base class for a supported joystick. One subclass per product under
`src/products/`; the library refers to `Product`, never to a subclass.

A product governs **everything** device-specific — zone names, the slot
inventory, the LED packet layout, the commit bytes, the USB interface and
endpoint, and the input report layout. Pass a different product and a different
wire format comes out. It also governs **types**: `setZone` accepts only that
product's zone names, `axis()` only its axis names.

Pass it as a class or an instance:

```ts
await Device.open(0x1234, { product: Warthog });      // class
await Device.open(0x1234, { product: new Warthog() }); // instance
await Device.open('044f:042a', { baseline: '#9bff37' }); // defaults to Solaris
```

### Abstract members

| | |
|---|---|
| `name` | product name |
| `defaultVendorId` | assumed when a device is identified by product id alone |
| `zones` | zone name → slots. Declare with `as const` to keep names literal |
| `led` | `LedSpec`: interface, endpoint, packet size and gap, slot inventory, chunks, commit bytes |
| `input` | `InputSpec`: interface, report size and id, button count, offsets, axis names |

### Provided

| | |
|---|---|
| `zoneNames()` | every zone name, in declaration order |
| `allZones()` | every `Zone` |
| `hasZone(name)` | |
| `slotsFor(name)` | slots, or `undefined` |
| `zone(name \| Zone)` | interned `Zone`; throws `UnknownZoneError` |
| `assertValidSlot(slot)` | throws `InvalidSlotError` |

### Type helpers

`ZoneNameOf<P>` and `AxisNameOf<P>` extract the literal name unions from a
product, which is how `Device<TProduct>` types its methods.

`Solaris extends Product`; `SOLARIS` is the shared instance.

### Adding a product

Subclass `Product` in `src/products/`, fill in the five abstract members, and
pass it to `Device.open`. Nothing in the library needs editing.

---

## `Zone`

A named group of LED slots — a plain value object with `name`, `slots` and
`size`. Zones belong to the product, so `Zone` names none of them itself; get one
with `product.zone('logo')`. Instances are interned per product.

Everywhere a zone is accepted you may pass the name or a `Zone`.

Solaris zones:

| Zone | LEDs |
|---|---|
| `logo` | 4 |
| `ring` | 6 |
| `button5` … `button8` | 1 each |
| `button16` … `button19` | 1 each |

The zone names come from the Windows Control Panel's labels. **Which HID button
index sits under which labelled LED was never captured** — do not assume button
index 5 is `button5`. Determine it on your own unit by logging `button` events.

---

## `LedTable`

The full colour state of a product's slots — 18 for Solaris. Usually reached via
`device.table`, but usable standalone for building a table offline:
`new LedTable(product, fill)`.

`setAll`, `setSlot`, `setZone`, `setZoneColors` (all chainable, same count check),
`getSlot`,
`getZone` (`null` when a zone's LEDs disagree), `getZoneColors`, `clone`,
`equals`, `fingerprint`, `toPackets()`.

```ts
const table = new LedTable(SOLARIS, '#9bff37');
table.setZone('button5', '#a80007');
const [chunkA, chunkB, commit1, commit2] = table.toPackets();
```

`toPackets()` needs no hardware — useful for testing a port against the fixture
in [PROTOCOL.md §4.7](PROTOCOL.md#47-worked-example).

---

## `InputReport`

One decoded 64-byte report.

`InputReport.parse(product, buffer)`, `isPressed(n)`, `pressedButtons()`,
`axis(name)`, `axisNormalized(name)` (-1..1), `axes()`, `hat`,
`hatDirection()`.

Button range and axis names come from the product. Solaris: buttons 1-44, axes
`x`, `y`, `z`, `rz`, `ry`, `rx`, `slider`, `dial`.

---

## Errors

All extend `SolarisError`.

| | |
|---|---|
| `DeviceNotFoundError` | Not connected, or malformed USB id |
| `PermissionDeniedError` | `/dev/bus/usb` not writable — missing udev rule |
| `NotOpenError` | Called before `open()` or after `close()` |
| `InvalidColorError` | Unparseable colour |
| `UnknownZoneError` | No such zone |
| `InvalidSlotError` | No such slot |
| `ZoneSizeMismatchError` | Per-LED colour count did not match the zone |
| `InvalidReportError` | Malformed input report |

---

## Lower-level pieces

Exported for reuse; `Device` composes them.

| | |
|---|---|
| `UsbId` | Vendor/product pair. `UsbId.parse('044f:042a')`, `UsbId.from(input)` |
| `LedWriter` | libusb output. `open()`, `send(packets)`, `close()` |
| `HidInputReader` | hidraw input. `start()`, `stop()`, emits `report` |
| `HidrawLocator` | `find(vendorId, productId)` → path or `null` |
| `WriteQueue` | Serialises and rate limits. `push(task)`, `drain()` |
| `constants` | Every protocol literal, named |
