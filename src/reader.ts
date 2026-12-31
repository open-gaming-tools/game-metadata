import {
  type GameRef,
  type IdentityOrigin,
  type IdentitySource,
  identityIndex,
  refKey,
  sourceFromGroups,
} from "@open-gaming-tools/game-identity";
import {
  type GameMetadata,
  type MetadataRecord,
  metadataFrom,
  type OriginRecords,
  type SourceOrder,
} from "./metadata";

/** The port a source of metadata answers. */
export interface MetadataSource {
  readonly origin: IdentityOrigin;
  /** What it says of the refs asked; one it does not know has no record. */
  records(refs: readonly GameRef[]): Promise<readonly MetadataRecord[]>;
}

/** What a reader reads from. */
export interface MetadataReaderOptions {
  /** The sources, the first that knows a field winning. */
  readonly sources: readonly MetadataSource[];
  /** Which refs are the same game; without it, each ref is a game of its own. */
  readonly identities?: IdentitySource;
  readonly order?: SourceOrder;
}

/** A source that gave no answer. */
export interface FailedSource {
  readonly origin: IdentityOrigin;
  readonly error: unknown;
}

/** The games asked, in order, and the sources that failed, whose values the games lack. */
export interface MetadataAnswer {
  readonly games: readonly GameMetadata[];
  readonly failed: readonly FailedSource[];
}

/** Reads the metadata of games. */
export interface MetadataReader {
  read(refs: readonly GameRef[]): Promise<MetadataAnswer>;
}

/** A source over records in hand: a platform's values, the user's own edits, a test. */
export const sourceFromRecords = (
  origin: IdentityOrigin,
  records: readonly MetadataRecord[],
): MetadataSource => ({
  origin,
  async records(refs) {
    const asked = new Set(refs.map(refKey));
    return records.filter((record) => asked.has(refKey(record.ref)));
  },
});

async function answerOf(
  source: MetadataSource,
  refs: readonly GameRef[],
): Promise<OriginRecords | FailedSource> {
  const { origin } = source;
  try {
    return { origin, records: await source.records(refs) };
  } catch (error) {
    return { origin, error };
  }
}

/**
 * A reader over sources. Each source is asked once a read, for every ref of the games asked. One
 * that fails leaves the others' answers standing; a read rejects only when `identities` does.
 * @example
 * const reader = metadataReader({ sources: [edits, wikidata], identities });
 * const { games, failed } = await reader.read([steamRef(367520)]);
 */
export function metadataReader(options: MetadataReaderOptions): MetadataReader {
  const { sources, identities = sourceFromGroups([]), order } = options;
  return {
    async read(asked) {
      const found = await identities.identities(asked);
      const index = identityIndex(found);
      const games = asked.map((ref) => ({ ref, identity: index.of(ref) }));
      const refs = found.flatMap((identity) => identity.refs);
      const answers = await Promise.all(sources.map((source) => answerOf(source, refs)));
      return {
        games: metadataFrom(
          games,
          answers.filter((answer) => "records" in answer),
          order,
        ),
        failed: answers.filter((answer) => "error" in answer),
      };
    },
  };
}
