import { FIELDS, FILTERS, SCHEMA } from "@open-gaming-tools/game-criteria";
import {
  type GameRef,
  identitiesFrom,
  identityIndex,
  steamRef,
} from "@open-gaming-tools/game-identity";
import { resolve, snapshotFrom } from "@santojon/resolver";
import { describe, expect, it } from "vitest";
import { METADATA_FIELDS, type MetadataValues } from "../src/fields";
import { cellsOf, metadataFrom, type OriginRecords, type SourceOrder } from "../src/metadata";

const game = steamRef(367520);
const demo = steamRef(598190);
const added: GameRef = { store: "shortcut", id: "hk" };
const index = identityIndex(identitiesFrom([{ refs: [game, demo, added] }]));
const asked = (ref: GameRef) => ({ ref, identity: index.of(ref) });

const from = (source: string, ref: GameRef, values: MetadataValues): OriginRecords => ({
  origin: { source },
  records: [{ ref, values }],
});

const read = (ref: GameRef, sources: OriginRecords[], order?: SourceOrder) => {
  const [found] = metadataFrom([asked(ref)], sources, order);
  if (!found) throw new Error("no game");
  return found;
};

describe("the metadata of a game", () => {
  it("takes each field from the first source that knows it", () => {
    const { values } = read(game, [
      from("edits", game, { name: "My Knight" }),
      from("store", game, { name: "Hollow Knight", genres: ["Action"] }),
    ]);
    expect(values.name).toEqual({ value: "My Knight", origin: { source: "edits" }, ref: game });
    expect(values.genres).toEqual({ value: ["Action"], origin: { source: "store" }, ref: game });
    expect(values).not.toHaveProperty("developers");
  });

  it("reads a field from the source its order names first", () => {
    const sources = [
      from("store", game, { name: "Hollow Knight", genres: ["Action"] }),
      from("wikidata", game, { name: "Hollow Knight (2017)", genres: ["Metroidvania"] }),
    ];
    const { values } = read(game, sources, { genres: ["missing", "wikidata"] });
    expect(values.genres?.value).toEqual(["Metroidvania"]);
    expect(values.name?.value).toBe("Hollow Knight");
  });

  it("gives a shortcut what is known of its Steam app, naming the app", () => {
    const { ref, values } = read(added, [from("store", game, { genres: ["Action"] })]);
    expect(ref).toEqual(added);
    expect(values.genres?.ref).toEqual(game);
  });

  it("prefers what a source says of the ref asked", () => {
    const store: OriginRecords = {
      origin: { source: "store" },
      records: [
        { ref: game, values: { name: "Hollow Knight", genres: ["Action"] } },
        { ref: demo, values: { name: "Hollow Knight Demo" } },
      ],
    };
    const { values } = read(demo, [store]);
    expect(values.name?.value).toBe("Hollow Knight Demo");
    expect(values.genres?.ref).toEqual(game);
  });

  it("joins two records of one ref, the first that knows a field keeping it", () => {
    const store: OriginRecords = {
      origin: { source: "store" },
      records: [
        { ref: game, values: { name: "First" } },
        { ref: game, values: { name: "Second", franchise: "Hollow Knight" } },
      ],
    };
    const { values } = read(game, [store]);
    expect([values.name?.value, values.franchise?.value]).toEqual(["First", "Hollow Knight"]);
  });

  it("never mixes the lists of two sources, and takes an empty one as known", () => {
    const { values } = read(game, [
      from("store", game, { storeTags: [] }),
      from("other", game, { storeTags: ["Souls-like"] }),
    ]);
    expect(values.storeTags).toEqual({ value: [], origin: { source: "store" }, ref: game });
  });
});

describe("values a field cannot be", () => {
  const kept = (values: object) =>
    cellsOf(read(game, [from("store", game, values as MetadataValues)]));

  it("trims texts and keeps each item of a list once", () => {
    expect(kept({ name: "  Hollow Knight ", genres: ["Action", " Action", ""] })).toEqual({
      "game.name": "Hollow Knight",
      "game.genres": ["Action"],
    });
  });

  it("reads blanks, the date 0 and numbers out of range as not known", () => {
    expect(kept({ name: " ", releaseDate: 0, reviewPercent: 101, genres: [" "] })).toEqual({});
    expect(kept({ metacritic: Number.NaN, franchise: null, developers: "Team Cherry" })).toEqual(
      {},
    );
    expect(kept({ reviewPercent: -1, unheard: "of" })).toEqual({});
  });

  it("keeps a score of 0", () => {
    expect(kept({ reviewPercent: 0, metacritic: 90 })).toEqual({
      "game.metacritic": 90,
      "game.reviewPercent": 0,
    });
  });
});

describe("the fields as game-criteria reads them", () => {
  it("has a field of the catalog for each of its own, in the catalog's order", () => {
    const ids = METADATA_FIELDS.map((field) => `game.${field}`);
    expect(FIELDS.map((field) => field.id).filter((id) => ids.includes(id))).toEqual(ids);
  });

  it("fills a snapshot the catalog's filters pass games of", () => {
    const full: Required<MetadataValues> = {
      name: "Hollow Knight",
      releaseDate: Date.parse("2017-02-24T00:00:00Z"),
      metacritic: 90,
      reviewPercent: 97,
      genres: ["Action"],
      storeCategories: ["Single-player"],
      storeCategoryIds: ["2"],
      storeTags: ["Metroidvania"],
      playModes: ["any", "single"],
      languages: ["en"],
      interfaceLanguages: ["en"],
      audioLanguages: ["en"],
      subtitleLanguages: ["en"],
      franchise: "Hollow Knight",
      developers: ["Team Cherry"],
      publishers: ["Team Cherry"],
    };
    const cells = cellsOf(read(added, [from("store", game, full)]));
    expect(Object.keys(cells)).toHaveLength(METADATA_FIELDS.length);
    const { snapshot, diagnostics } = snapshotFrom([{ id: 1, ...cells }, { id: 2 }], SCHEMA);
    expect(diagnostics).toEqual([]);
    if (!snapshot) throw new Error("no snapshot");
    const conditions = [
      { filter: "genres", options: { genres: ["Action"] } },
      { filter: "developer", options: { developers: ["Team Cherry"] } },
      { filter: "multiplayerType" },
    ];
    const { ids } = resolve(
      {
        source: { kind: "filter", condition: { match: "all", conditions } },
        limit: 10,
        viewId: "test",
        seed: 1,
        clock: { now: Date.parse("2026-12-01T12:00:00Z"), offsetMinutes: 0 },
        definitions: { filters: FILTERS },
      },
      snapshot,
    );
    expect(ids).toEqual([1]);
  });
});
