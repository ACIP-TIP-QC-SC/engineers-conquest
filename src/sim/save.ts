/**
 * Saving the rules state. A save is plain JSON: every whole-number array and
 * counter of an object, by name, so a reloaded match carries on exactly as the
 * original would (the same checksum, update after update). Names in `skip`
 * are handled by the owner (references, derived data, nested objects).
 */

export type Packed = Record<string, number | number[]>;

type Ints = Int32Array | Uint8Array | Int8Array | Uint16Array | Int16Array | Uint32Array;

/** Copies the typed arrays and numbers held by `obj`, except those named in `skip`. */
export function pack(obj: object, skip: ReadonlySet<string>): Packed {
  const out: Packed = {};
  for (const [k, v] of Object.entries(obj)) {
    if (skip.has(k)) continue;
    if (ArrayBuffer.isView(v) && !(v instanceof DataView)) out[k] = Array.from(v as Ints);
    else if (typeof v === 'number') out[k] = v;
  }
  return out;
}

/** Puts packed values back. Arrays are refilled in place, or replaced when their length changed. */
export function unpack(obj: object, data: Packed): void {
  const o = obj as Record<string, unknown>;
  for (const [k, v] of Object.entries(data)) {
    const cur = o[k];
    if (typeof v === 'number') {
      if (typeof cur !== 'number') throw new Error(`save: ${k} is not a number here`);
      o[k] = v;
    } else {
      if (!ArrayBuffer.isView(cur)) throw new Error(`save: ${k} is not an array here`);
      const arr = cur as Ints;
      if (arr.length === v.length) arr.set(v);
      else o[k] = new (arr.constructor as new (a: number[]) => Ints)(v);
    }
  }
}
