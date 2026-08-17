/**
 * A readonly array of a statically known length.
 *
 * Used to make "one colour per LED" checkable at compile time. When the length
 * is not a literal — a plain `number` — this degrades to an ordinary readonly
 * array rather than failing, so only the runtime check applies.
 */
export type FixedLengthArray<
  TItem,
  TLength extends number,
  TAcc extends TItem[] = [],
> = number extends TLength
  ? readonly TItem[]
  : TAcc extends { length: TLength }
    ? readonly [...TAcc]
    : FixedLengthArray<TItem, TLength, [...TAcc, TItem]>;
