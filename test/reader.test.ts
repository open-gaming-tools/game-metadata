import { type GameRef, sourceFromGroups, steamRef } from "@open-gaming-tools/game-identity";
import { describe, expect, it } from "vitest";
import { type MetadataSource, metadataReader, sourceFromRecords } from "../src/reader";

const game = steamRef(367520);
const added: GameRef = { store: "shortcut", id: "hk" };
const identities = sourceFromGroups([{ origin: { source: "links" }, refs: [game, added] }]);
const store = sourceFromRecords({ source: "store" }, [
  { ref: game, values: { genres: ["Action"] } },
  { ref: steamRef(620), values: { genres: ["Puzzle"] } },
]);

describe("a reader over sources", () => {
  it("answers each ref asked, in order, through its identity", async () => {
    const reader = metadataReader({ sources: [store], identities });
    const { games, failed } = await reader.read([added, steamRef(620), game]);
    expect(games.map(({ ref }) => ref)).toEqual([added, steamRef(620), game]);
    expect(games.map(({ values }) => values.genres?.value)).toEqual([
      ["Action"],
      ["Puzzle"],
      ["Action"],
    ]);
    expect(failed).toEqual([]);
  });

  it("asks a source once, for every ref of the games", async () => {
    const asked: (readonly GameRef[])[] = [];
    const source: MetadataSource = {
      origin: { source: "store" },
      async records(refs) {
        asked.push(refs);
        return [];
      },
    };
    await metadataReader({ sources: [source], identities }).read([added, game]);
    expect(asked).toEqual([[added, game]]);
  });

  it("takes each ref as a game of its own without identities", async () => {
    const { games } = await metadataReader({ sources: [store] }).read([added, game]);
    expect(games.map(({ values }) => values.genres?.value)).toEqual([undefined, ["Action"]]);
  });

  it("names a source that fails and keeps the others", async () => {
    const error = new Error("offline");
    const broken: MetadataSource = {
      origin: { source: "wikidata" },
      records: () => Promise.reject(error),
    };
    const { games, failed } = await metadataReader({ sources: [broken, store] }).read([game]);
    expect(games[0]?.values.genres?.origin).toEqual({ source: "store" });
    expect(failed).toEqual([{ origin: { source: "wikidata" }, error }]);
  });

  it("reads each field in the order given", async () => {
    const other = sourceFromRecords({ source: "other" }, [
      { ref: game, values: { genres: ["Metroidvania"] } },
    ]);
    const reader = metadataReader({ sources: [store, other], order: { genres: ["other"] } });
    const { games } = await reader.read([game]);
    expect(games[0]?.values.genres?.value).toEqual(["Metroidvania"]);
  });
});
