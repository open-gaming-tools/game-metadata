import { steamRef } from "@open-gaming-tools/game-identity";
import { describe, expect, it } from "vitest";
import { wikidataSource } from "../src/wikidata";

const entity = (id: string) => ({ type: "uri", value: `http://www.wikidata.org/entity/${id}` });
const text = (value: string, lang?: string) => ({
  type: "literal",
  value,
  ...(lang ? { "xml:lang": lang } : {}),
});

const about = (steam: string, item: string) => ({
  label: (field: string, node: string, value: string, lang = "en") => ({
    steam: text(steam),
    item: entity(item),
    field: text(field),
    node: entity(node),
    value: text(value, lang),
  }),
  plain: (field: string, value: object) => ({
    steam: text(steam),
    item: entity(item),
    field: text(field),
    value,
  }),
});

const answer = (...bindings: object[]) => ({ head: { vars: [] }, results: { bindings } });
const read = async (rows: object[], language?: string) => {
  const source = wikidataSource({ ask: async () => answer(...rows), language });
  return source.records([steamRef(10), steamRef(20)]);
};

const ten = about("10", "Q1");

describe("what Wikidata says", () => {
  it("gives the fields of a game", async () => {
    const records = await read([
      ten.label("name", "Q1", "Harbour Lights", "mul"),
      ten.label("genres", "Q3", "puzzle video game"),
      ten.label("genres", "Q2", "adventure game"),
      ten.label("franchise", "Q4", "Harbour"),
      ten.label("developers", "Q5", "Kea Works"),
      ten.label("publishers", "Q6", "Tui House"),
      ten.plain("playModes", entity("Q6895044")),
      ten.plain("playModes", entity("Q1758804")),
      ten.plain("playModes", entity("Q999")),
      ten.plain("releaseDate", text("2021-03-02T00:00:00Z")),
      ten.plain("releaseDate", text("2020-11-05T00:00:00Z")),
    ]);
    expect(records).toEqual([
      {
        ref: steamRef(10),
        values: {
          name: "Harbour Lights",
          releaseDate: Date.parse("2020-11-05T00:00:00Z"),
          genres: ["adventure game", "puzzle video game"],
          playModes: ["any", "coop", "multi"],
          franchise: "Harbour",
          developers: ["Kea Works"],
          publishers: ["Tui House"],
        },
      },
    ]);
  });

  it("leaves what nobody filled unknown", async () => {
    const [record] = await read([ten.label("name", "Q1", "Harbour Lights")]);
    expect(record?.values).toEqual({ name: "Harbour Lights" });
  });

  it("prefers the language asked, then the name for every language, then English", async () => {
    const rows = [
      ten.label("genres", "Q2", "adventure game", "en"),
      ten.label("genres", "Q2", "Adventure", "de"),
      ten.label("genres", "Q3", "puzzle video game", "en"),
      ten.label("developers", "Q5", "Kea Works Ltd", "en"),
      ten.label("developers", "Q5", "Kea Works", "mul"),
    ];
    const [record] = await read(rows, "de-AT");
    expect(record?.values.genres).toEqual(["Adventure", "puzzle video game"]);
    expect(record?.values.developers).toEqual(["Kea Works"]);
  });

  it("says nothing of an app id two items carry", async () => {
    const rows = [
      ten.label("name", "Q1", "Harbour Lights"),
      about("10", "Q7").label("name", "Q7", "Harbour Lights: Gold"),
      about("20", "Q8").label("name", "Q8", "Rimu"),
    ];
    expect((await read(rows)).map(({ ref }) => ref)).toEqual([steamRef(20)]);
  });
});

describe("what Wikidata is asked", () => {
  const queries = async (refs: Parameters<ReturnType<typeof wikidataSource>["records"]>[0]) => {
    const sent: string[] = [];
    const ask = async (query: string) => {
      sent.push(query);
      return answer();
    };
    await wikidataSource({ ask, language: "en-NZ" }).records(refs);
    return sent;
  };

  it("asks only for Steam app ids, each once", async () => {
    const shortcut = { store: "shortcut", id: "1" };
    const forged = { store: "steam", id: '1" } #' };
    const sent = await queries([steamRef(10), shortcut, forged, steamRef(10)]);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain('VALUES ?steam { "10" }');
    expect(sent[0]).toContain('IN ("en-nz", "en", "mul")');
    expect(await queries([shortcut])).toEqual([]);
  });

  it("splits a long list", async () => {
    const refs = Array.from({ length: 101 }, (_, i) => steamRef(i + 1));
    expect(await queries(refs)).toHaveLength(2);
  });

  it("fails on an answer that is not one, and on a language that is not one", async () => {
    const source = wikidataSource({ ask: async () => ({ error: "busy" }) });
    await expect(source.records([steamRef(10)])).rejects.toThrow(TypeError);
    const empty = wikidataSource({ ask: async () => undefined });
    await expect(empty.records([steamRef(10)])).rejects.toThrow(TypeError);
    expect(() => wikidataSource({ ask: async () => ({}), language: 'en") }' })).toThrow(RangeError);
  });
});
