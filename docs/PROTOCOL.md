# Solaris Base wire protocol

Everything needed to drive the LEDs and read the inputs, without reference to any
particular language. This is the document to port from; the TypeScript in `src/`
is one implementation of it, and `src/products/solaris.ts` maps one-to-one onto
the tables below.

Reverse engineered from USB captures of the Windows Thrustmaster Control Panel,
then verified against hardware on Linux.

---

## 1. Device topology

Each unit enumerates as a **composite USB device with two interfaces**.

| Interface | Class | Purpose | How to reach it |
|---|---|---|---|
| 0 | `0x03` (HID) | Joystick input — buttons, axes, hat | Kernel HID driver; on Linux a `/dev/hidrawN` node |
| 1 | `0xff` (vendor) | **LED control** | Raw USB only |

### Interface 1 is not HID

This is the single most important fact for a port, and the one most likely to
waste your time.

Interface 1 carries something that *looks* like HID — its packets begin with a
byte that behaves as a report id — but `bInterfaceClass` is `0xff`,
vendor-specific. It is not a HID interface:

- The kernel's generic HID driver never claims it, so it **never becomes a hidraw
  or HID device node** on Linux, macOS or Windows.
- Any HID library (`hidapi`, `node-hid`, `pywinusb`, …) therefore **cannot open
  it at all** — it will not even appear in a device enumeration.
- On Windows the interface is claimed by Thrustmaster's own `tmhbulk` driver.
- On Linux **nothing binds it**, so a libusb claim succeeds directly with no
  driver to detach first.

Use libusb, or your platform's raw-USB equivalent. Not a HID library.

### Endpoints on interface 1

| Endpoint | Direction | Type | Max packet | Interval |
|---|---|---|---|---|
| `0x02` | OUT | Interrupt | 64 bytes | 4 ms |
| `0x82` | IN | Interrupt | 64 bytes | 4 ms |

Only `0x02` is needed to set colours. Nothing is known about what `0x82` returns;
see [§7](#7-open-questions).

### Identifying a device

Match on `idVendor` / `idProduct`, never on bus address — the address changes
between sessions.

The two units this protocol was captured from, given as examples rather than as
values to hardcode:

| Unit | VID:PID | Idle colour of its stored profile |
|---|---|---|
| Station 1 | `044f:0422` | `#ea7004` (orange) |
| Station 2 | `044f:042a` | `#9bff37` (green) |

The idle colour is **per unit, not per protocol** — it is whatever profile that
unit happens to have stored. Treat it as configuration supplied by the user. It
matters because of [§4.4](#44-you-must-send-the-whole-table).

---

## 2. Permissions (Linux)

Raw USB device nodes are root-only by default, so a libusb open fails with
`LIBUSB_ERROR_ACCESS` until a udev rule grants access:

```
SUBSYSTEM=="usb", ATTR{idVendor}=="044f", ATTR{idProduct}=="0422", MODE="0660", GROUP="plugdev", TAG+="uaccess"
SUBSYSTEM=="usb", ATTR{idVendor}=="044f", ATTR{idProduct}=="042a", MODE="0660", GROUP="plugdev", TAG+="uaccess"
```

Then `udevadm control --reload-rules && udevadm trigger`.

Reading input needs no rule: logind already puts an ACL on hidraw nodes for the
logged-in user.

---

## 3. Finding the hidraw node (input, Linux)

Do not hardcode `/dev/hidrawN` — the number changes on every replug.

Do not use `/dev/input/by-id/` either: both units report the same product string
and the same serial number (`000000000000`), so their symlinks collide and only
one unit is reachable that way.

Resolve by id instead. For each entry in `/sys/class/hidraw/`, read
`<entry>/device/uevent` and look for:

```
HID_ID=0003:0000044F:0000042A
        │    │        └── product id, 8 hex digits, upper case
        │    └── vendor id, 8 hex digits, upper case
        └── bus type (0003 = USB)
```

Match the vendor and product portions; the corresponding node is `/dev/<entry>`.

---

## 4. LED output

### 4.1 The slot model

The device holds a flat table of **LED slots**. A slot is one physical LED,
addressed by a single byte.

Slots that exist:

```
0x01 0x02 0x03 0x04 0x05 0x06 0x07 0x08 0x09 0x0a 0x0b 0x0c 0x0d 0x0e
0x10 0x11 0x12 0x13
```

**`0x0f` does not exist.** No capture ever references it and the packet layout
skips over it. There are 18 slots in total.

### 4.2 Zones

Slots do not follow the numbering printed on the device. This mapping was
captured empirically per zone and cannot be derived:

| Zone | Slots | LEDs |
|---|---|---|
| Logo | `0x01` `0x02` `0x03` `0x04` | 4 |
| Ring (station) | `0x06` `0x07` `0x0c` `0x0d` `0x0e` `0x10` | 6 |
| Button 5 | `0x12` | 1 |
| Button 6 | `0x11` | 1 |
| Button 7 | `0x13` | 1 |
| Button 8 | `0x05` | 1 |
| Button 16 | `0x09` | 1 |
| Button 17 | `0x08` | 1 |
| Button 18 | `0x0a` | 1 |
| Button 19 | `0x0b` | 1 |

Note Button 5 → `0x12` but Button 6 → `0x11` and Button 7 → `0x13`. Do not try to
compute this.

**Slot `0x10` is used twice**, by two different zones in two different report
variants: it is one of the ring's six LEDs in the main table, and it is
HandleRing's own slot in the separate report described in
[§4.6](#46-handlering-not-implemented). They do not collide in practice, but it
is a real address reuse.

### 4.3 Packet format

Every packet is exactly **64 bytes**, zero-padded.

**LED chunk** — a 5-byte header followed by 14 slot entries of 4 bytes each
(5 + 56 = 61 bytes, then 3 bytes of zero padding):

```
offset  0  1  2  3  4   5  6  7  8   9 10 11 12  ...        61 62 63
       ┌──────────────┬────────────┬────────────┬─────┬──────────────┐
       │    header    │  entry 0   │  entry 1   │ ... │   padding    │
       └──────────────┴────────────┴────────────┴─────┴──────────────┘
                       R  G  B slot  R  G  B slot
```

Each entry is `red, green, blue, slotIndex`. **RGB is plain, unswapped byte
order.** The slot index is the last byte of its own entry, not the first.

**Commit packet** — 2 bytes then all zeros:

```
offset  0     1     2 .. 63
       0x02  stage  0x00 …
```

### 4.4 You must send the whole table

The device requires the **entire known table on every write**, not just the slot
that changed. The official software always emitted the same full span, and there
is no known way to read the current table back.

Two consequences a port must handle:

1. Keep the full table in memory as the source of truth. Mutate it, then send all
   of it.
2. On the very first write you will overwrite every LED, including ones you did
   not mean to touch. Whatever colour you put in the untouched slots is what the
   device will show. This is why the idle colour of the unit is an input to the
   library rather than a constant.

### 4.5 The write sequence

Four packets, in this order, roughly 2–4 ms apart:

| # | Bytes 0–4 | Slots carried |
|---|---|---|
| 1 | `01 08 0f ff 00` | `0x01`–`0x0e` (14 slots) |
| 2 | `01 08 05 ff 0f` | `0x10 0x11 0x12 0x13` then `0x05`–`0x0e` (14 slots) |
| 3 | `02 08` + zeros | — commit, stage 1 |
| 4 | `02 88` + zeros | — commit, stage 2 |

Both headers were **byte-identical in every capture** regardless of which slot or
colour changed. They are constants; do not try to compute them.

Chunk 2 deliberately **repeats slots `0x05`–`0x0e`** from chunk 1. Send the same
colour for a repeated slot in both chunks.

Slot order within each chunk is fixed and must be preserved:

```
chunk 1: 01 02 03 04 05 06 07 08 09 0a 0b 0c 0d 0e
chunk 2: 10 11 12 13 05 06 07 08 09 0a 0b 0c 0d 0e
```

### 4.6 HandleRing (not implemented)

HandleRing uses a third report variant: same first byte `0x01` but second byte
`0x88`, header `01 88 01 ff 00`, carrying chunk 2's 14-slot layout with only
`0x10` differing.

In captures where a main-table LED changed, this report also appeared, mirroring
chunk 2 byte for byte. Whether the device requires that echo or it is an artefact
of how the official software is written is **not established**. This library does
not send it, and the hardware accepts writes without it.

### 4.7 Worked example

Station 2 (idle `#9bff37`), Button 5 → `#a80007`. This is the exact byte sequence
produced by this library, and it matches the capture it was derived from:

```
chunk A
   0 | 01 08 0f ff 00 9b ff 37 01 9b ff 37 02 9b ff 37
  16 | 03 9b ff 37 04 9b ff 37 05 9b ff 37 06 9b ff 37
  32 | 07 9b ff 37 08 9b ff 37 09 9b ff 37 0a 9b ff 37
  48 | 0b 9b ff 37 0c 9b ff 37 0d 9b ff 37 0e 00 00 00

chunk B
   0 | 01 08 05 ff 0f 9b ff 37 10 9b ff 37 11 a8 00 07
  16 | 12 9b ff 37 13 9b ff 37 05 9b ff 37 06 9b ff 37
  32 | 07 9b ff 37 08 9b ff 37 09 9b ff 37 0a 9b ff 37
  48 | 0b 9b ff 37 0c 9b ff 37 0d 9b ff 37 0e 00 00 00

commit 1
   0 | 02 08 00 00 00 … (all zero)

commit 2
   0 | 02 88 00 00 00 … (all zero)
```

Reading chunk B: after the header, entry 0 is `9b ff 37` for slot `0x10`, entry 1
is `9b ff 37` for slot `0x11`, entry 2 is **`a8 00 07` for slot `0x12`** — the
change — and so on.

Use this block as a fixture. A port that reproduces these bytes has the output
side right.

### 4.8 Write rate

The commit packets appear to persist into the unit's stored profile, which is
probably flash. Each unit does keep its own configuration across power cycles.

Whether the commit truly writes flash is **unconfirmed** — see
[§7](#7-open-questions). Until it is, a port should:

- serialise writes, so two colour changes never interleave their four packets;
- rate limit — this library defaults to one write per 100 ms;
- skip writes that would not change anything, by comparing against the last table
  actually sent.

Avoid animation loops driven at frame rate.

---

## 5. Input

Read 64-byte reports from interface 0. On Linux each `read()` on the hidraw node
returns exactly one report.

The device sends reports continuously, roughly 6 per second even when nothing is
touched. **Detect edges by diffing against the previous report**; do not treat
the arrival of a report as an event.

### 5.1 Report layout

```
byte  0      report id, always 0x01
byte  1-5    buttons 1-40, one bit each, LSB first
byte  6      low nibble: buttons 41-44   high nibble: padding
byte  7-11   padding
byte 12      hat switch
byte 13-28   8 axes, uint16 little-endian
byte 29-63   constant zero
```

### 5.2 Buttons

44 buttons, bits `0..43` starting at byte 1, least significant bit first. For a
1-based button number `n`:

```
byteIndex = 1 + (n - 1) / 8        (integer division)
bitIndex  = (n - 1) % 8
pressed   = (report[byteIndex] >> bitIndex) & 1
```

**At least one control is a latched toggle switch, not a momentary button.** On
the unit tested here, index 20 reads as permanently held. Seed your previous
state from the first report received rather than from all-zero, otherwise every
latched switch fires a spurious press the moment you start reading.

### 5.3 Axes

Eight 16-bit little-endian values starting at byte 13, in this fixed order:

| Index | Offset | Axis |
|---|---|---|
| 0 | 13 | X |
| 1 | 15 | Y |
| 2 | 17 | Z |
| 3 | 19 | Rz |
| 4 | 21 | Ry |
| 5 | 23 | Rx |
| 6 | 25 | Slider |
| 7 | 27 | Dial |

Range `0x0000`–`0xffff`, resting at `0x8000`. They jitter constantly, so apply a
threshold before reporting movement.

### 5.4 Hat

Byte 12, low nibble. `0`–`7` clockwise from north; `8` means centred.

### 5.5 HID report descriptor

142 bytes, identical on both units, confirmed byte-for-byte against the hardware:

```
05 01 09 04 A1 01 85 01 05 09 19 01 29 2C 15 00
25 01 75 01 95 2C 81 02 95 2C 81 03 05 01 09 39
15 00 25 07 35 00 46 3B 01 65 14 75 04 95 01 81
42 65 00 75 04 95 01 81 03 05 01 09 30 09 31 09
32 09 35 09 34 09 33 09 36 09 37 15 00 27 FF FF
00 00 75 10 95 08 81 02 09 50 15 00 26 FF 00 75
08 95 23 81 03 09 47 85 F2 15 00 26 FF 00 75 08
95 3F B1 02 09 47 85 F1 15 00 26 FF 00 75 08 95
3F B1 02 09 48 85 F3 75 08 95 3F B1 02 C0
```

It also declares three **feature reports** — `0xF1`, `0xF2`, `0xF3`, 63 bytes
each, over control transfers. An early guess held that LED colour was written
through these. **It is not.** Colour goes over interface 1 as described above.
What the feature reports actually do is unknown.

---

## 6. Porting checklist

Work in this order; each step is verifiable without the one after it.

1. **Packet building — no hardware needed.** Implement the slot table, the two
   chunk headers, the slot orders, and the commit packets. Verify against the
   fixture in [§4.7](#47-worked-example). Get this exactly right before touching
   USB.
2. **Report parsing — no hardware needed.** Implement §5.1–5.4. Feed it a
   captured report and check the decoded buttons and axes.
3. **Permissions.** Install the udev rule, confirm `/dev/bus/usb/...` is
   writable.
4. **USB output.** Open by VID/PID, claim interface 1, send the four packets to
   endpoint `0x02` with a ~4 ms gap. One LED should change.
5. **Input.** Resolve the hidraw node per §3, read 64-byte reports, seed state
   from the first one, then diff.

Pseudocode for one colour change:

```
table = map from slot -> (r, g, b), covering all 18 slots
table[0x12] = (0xa8, 0x00, 0x07)

chunkA = header(01 08 0f ff 00) + concat(entry(table[s], s) for s in CHUNK_A_SLOTS)
chunkB = header(01 08 05 ff 0f) + concat(entry(table[s], s) for s in CHUNK_B_SLOTS)
pad both to 64 bytes

send(chunkA);  wait 4ms
send(chunkB);  wait 4ms
send(0x02, 0x08, zeros...);  wait 4ms
send(0x02, 0x88, zeros...)
```

---

## 7. Open questions

Unresolved. If you establish any of these, they are worth writing down.

- **Does the commit write flash?** Determines whether rate limiting matters and
  whether animation is viable. Testable: set a colour, power cycle the unit, see
  whether it survives.
- **Is the four-packet sequence strictly required?** Or is a commit alone enough
  once the table is known to the device?
- **What does interrupt IN `0x82` return?** If it can report the current table,
  the whole-table-on-every-write constraint becomes much less painful.
- **What are feature reports `0xF1` / `0xF2` / `0xF3` for?** Not colour.
- **Is the HandleRing echo required?** See [§4.6](#46-handlering-not-implemented).
- **A periodic `03 88` packet** with an all-zero payload appears about once per
  second in captures regardless of user action. Looks like a keepalive. Not sent
  by this library, and writes work without it.
- **Button-to-zone mapping.** The zone names in §4.2 come from the Windows
  Control Panel's labels. Which HID button index sits under which labelled LED
  was never captured, and the slot numbering already disagrees with the labels,
  so do not assume index N is label N. Determine it empirically per unit.
