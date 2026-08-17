# TODO

Project work. Protocol unknowns are tracked separately in
[docs/PROTOCOL.md §7](docs/PROTOCOL.md#7-open-questions).

## Automated tests

There are none. Correctness has only ever been checked by running throwaway
scripts by hand, which leaves nothing in the repo for anyone else to build on.

Most of it needs **no hardware**, which is the point — someone without a Solaris
Base should be able to work on the protocol layer:

- **Packet encoding against the documented fixture.** Build an `LedTable` with
  the Station 2 baseline `#9bff37`, set `button5` to `#a80007`, and compare the
  four packets byte-for-byte with
  [PROTOCOL.md §4.7](docs/PROTOCOL.md#47-worked-example). This is the single most
  valuable test: it pins the wire format to the document.
- **Chunk overlap.** Slots `0x05`–`0x0e` appear in both chunks; assert they carry
  identical bytes.
- **Colour parsing.** `#rrggbb`, `[r,g,b]`, `{r,g,b}`, `Color`, HSV conversion,
  and the rejections (`#000`, out-of-range channels).
- **Input report decoding.** Feed a captured 64-byte report and check buttons,
  axes and hat. Include the latched-switch case (an index held at rest) and that
  the first report seeds state without emitting events.
- **Zone colour counts.** Too few and too many both throw
  `ZoneSizeMismatchError`; the exact count passes.
- **A second product.** Subclass `Product` with a different packet layout and
  assert the output changes accordingly — this is what proves the product
  abstraction is real rather than decorative.

`node --test` covers all of it with no new dependency.

## Input example

`hold-red.js` was removed before the first release, so the events API
(`button`, `axis`, `hat`) currently has no runnable example. A read-only input
monitor that prints events and writes nothing would serve double duty: it is also
the tool for answering the open question below.

## Button index to LED zone mapping

The zone names come from the Windows Control Panel's labels. **Which HID button
index sits under which labelled LED was never captured**, and the slot numbering
already disagrees with the labels, so index 5 is not necessarily `button5`.

Determining it empirically per unit and writing it down would remove the largest
piece of guesswork left in the library.

## Smaller things

- CI: build, typecheck and lint on push.
- HandleRing, which needs the separate report variant described in
  [PROTOCOL.md §4.6](docs/PROTOCOL.md#46-handlering-not-implemented).
- Confirm whether the commit packets really write flash. It decides whether the
  write rate limiting matters and whether animation is viable at all.
