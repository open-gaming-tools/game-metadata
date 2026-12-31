import {
  type GameIdentity,
  type GameRef,
  type IdentityOrigin,
  refKey,
} from "@open-gaming-tools/game-identity";
import { knownValues, METADATA_FIELDS, type MetadataField, type MetadataValues } from "./fields";

/** What a source says of one ref. */
export interface MetadataRecord {
  readonly ref: GameRef;
  readonly values: MetadataValues;
}

/** The records of one source, with its name and the license of its data. */
export interface OriginRecords {
  readonly origin: IdentityOrigin;
  readonly records: readonly MetadataRecord[];
}

/** A value, the source it came from and the ref that source said it of. */
export interface OriginValue<T> {
  readonly value: T;
  readonly origin: IdentityOrigin;
  readonly ref: GameRef;
}

/** The metadata of one game; a field no source knows is left out. */
export interface GameMetadata {
  /** The ref asked for. */
  readonly ref: GameRef;
  readonly identity: GameIdentity;
  readonly values: {
    readonly [F in MetadataField]?: OriginValue<NonNullable<MetadataValues[F]>>;
  };
}

/**
 * For a field, the names of the sources to read first; the others follow in the order given.
 * @example
 * const order: SourceOrder = { name: ["my edits"], genres: ["my edits", "wikidata"] };
 */
export type SourceOrder = Readonly<Partial<Record<MetadataField, readonly string[]>>>;

interface Indexed {
  readonly origin: IdentityOrigin;
  readonly byRef: ReadonlyMap<string, MetadataValues>;
}

function indexed({ origin, records }: OriginRecords): Indexed {
  const byRef = new Map<string, MetadataValues>();
  for (const { ref, values } of records) {
    const key = refKey(ref);
    // The first record of a ref that knows a field keeps it.
    byRef.set(key, { ...knownValues(values), ...byRef.get(key) });
  }
  return { origin, byRef };
}

function inOrder(sources: readonly Indexed[], first: readonly string[] = []): readonly Indexed[] {
  const rank = ({ origin }: Indexed) => {
    const at = first.indexOf(origin.source);
    return at < 0 ? first.length : at;
  };
  return [...sources].sort((a, b) => rank(a) - rank(b));
}

function saidBy(
  field: MetadataField,
  refs: readonly GameRef[],
  { origin, byRef }: Indexed,
): OriginValue<unknown> | undefined {
  for (const ref of refs) {
    const value = byRef.get(refKey(ref))?.[field];
    if (value !== undefined) return { value, origin, ref };
  }
  return undefined;
}

function firstKnown(
  field: MetadataField,
  refs: readonly GameRef[],
  sources: readonly Indexed[],
): OriginValue<unknown> | undefined {
  for (const source of sources) {
    const found = saidBy(field, refs, source);
    if (found) return found;
  }
  return undefined;
}

const refsFrom = (asked: GameRef, identity: GameIdentity) => [
  asked,
  ...identity.refs.filter((ref) => refKey(ref) !== refKey(asked)),
];

/** A game asked for: a ref and the identity it belongs to. */
export interface AskedGame {
  readonly ref: GameRef;
  readonly identity: GameIdentity;
}

/**
 * The metadata of each game, in the order asked. A field takes the value of the first source that
 * knows it, and a source that knows it for several refs of the game gives the asked ref's first.
 * Lists of two sources are never mixed.
 */
export function metadataFrom(
  games: readonly AskedGame[],
  sources: readonly OriginRecords[],
  order: SourceOrder = {},
): GameMetadata[] {
  const all = sources.map(indexed);
  const byField = METADATA_FIELDS.map((field) => [field, inOrder(all, order[field])] as const);
  return games.map(({ ref, identity }) => {
    const refs = refsFrom(ref, identity);
    const found = byField.map(([field, from]) => [field, firstKnown(field, refs, from)] as const);
    return { ref, identity, values: Object.fromEntries(found.filter(([, value]) => value)) };
  });
}

/** The values as game-criteria's cells (`game.genres`), to spread in a row of its snapshot. */
export function cellsOf(game: GameMetadata): Record<string, string | number | readonly string[]> {
  return Object.fromEntries(
    Object.entries(game.values).map(([field, { value }]) => [`game.${field}`, value]),
  );
}
