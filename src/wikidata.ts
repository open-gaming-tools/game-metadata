// Wikidata's public query service: a SPARQL query in, the standard JSON results out.
import { type IdentityOrigin, steamRef } from "@open-gaming-tools/game-identity";
import type { MetadataValues } from "./fields";
import type { MetadataRecord } from "./metadata";
import type { MetadataSource } from "./reader";

/** Where Wikidata answers the queries of {@link wikidataSource}. */
export const WIKIDATA_ENDPOINT = "https://query.wikidata.org/sparql";

const ORIGIN: IdentityOrigin = { source: "wikidata", license: "CC0 1.0" };

/** What a Wikidata source needs. */
export interface WikidataOptions {
  /**
   * Sends one SPARQL query to {@link WIKIDATA_ENDPOINT} and gives the parsed body of the answer, in
   * `application/sparql-results+json`; it rejects when there is none.
   */
  ask(query: string): Promise<unknown>;
  /**
   * The language of the names, as a BCP 47 tag; English by default. A name missing in it is given
   * in its base language, then as written alike in every language, then in English.
   */
  readonly language?: string;
}

// A query may travel in an address, which a longer list of ids would outgrow.
const IDS_A_QUERY = 100;

const STEAM_ID = /^[1-9]\d*$/;
const TAG = /^[a-z]{2,3}(-[a-z\d]+)*$/;

// Q208850 is single-player, Q6895044 multiplayer and Q1758804 co-op.
const PLAY_MODES: Readonly<Record<string, string>> = {
  Q208850: "single",
  Q6895044: "multi",
  Q1758804: "coop",
};

const quoted = (texts: readonly string[], between = " ") =>
  texts.map((text) => `"${text}"`).join(between);

// One row a value: a row with every property would multiply them by one another. A date known only
// to the month or the year has a lower precision than 11, and says no day.
const queryFor = (ids: readonly string[], languages: readonly string[]) => `
SELECT ?steam ?item ?field ?node ?value WHERE {
  VALUES ?steam { ${quoted(ids)} }
  ?item wdt:P1733 ?steam .
  {
    VALUES (?field ?property) {
      ("genres" wdt:P136) ("franchise" wdt:P179) ("developers" wdt:P178) ("publishers" wdt:P123)
    }
    ?item ?property ?node .
    ?node rdfs:label ?value .
    FILTER(LANG(?value) IN (${quoted(languages, ", ")}))
  } UNION {
    BIND("name" AS ?field)
    BIND(?item AS ?node)
    ?item rdfs:label ?value .
    FILTER(LANG(?value) IN (${quoted(languages, ", ")}))
  } UNION {
    BIND("playModes" AS ?field)
    ?item wdt:P404 ?value .
  } UNION {
    BIND("releaseDate" AS ?field)
    ?item p:P577 ?release .
    ?release a wikibase:BestRank ; psv:P577 ?time .
    ?time wikibase:timePrecision 11 ; wikibase:timeValue ?value .
  }
}`;

interface Term {
  readonly value: string;
  readonly "xml:lang"?: string;
}

interface Row {
  readonly steam: Term;
  readonly item: Term;
  readonly field: Term;
  readonly node?: Term;
  readonly value: Term;
}

function rowsOf(answer: unknown): readonly Row[] {
  const rows = (answer as { results?: { bindings?: unknown } } | undefined)?.results?.bindings;
  if (!Array.isArray(rows)) throw new TypeError("Not a SPARQL JSON answer");
  return rows;
}

function groupBy(rows: readonly Row[], key: (row: Row) => string | undefined): Map<string, Row[]> {
  const groups = new Map<string, Row[]>();
  for (const row of rows) {
    const name = key(row) ?? "";
    groups.set(name, [...(groups.get(name) ?? []), row]);
  }
  return groups;
}

// The rows come in no order, so names are sorted for the same answer to read the same.
function namesIn(rows: readonly Row[], languages: readonly string[]): string[] {
  const rank = (row: Row) => languages.indexOf(row.value["xml:lang"] ?? "");
  const nodes = [...groupBy(rows, (row) => row.node?.value).values()];
  const names = nodes.map((labels) => labels.reduce((a, b) => (rank(b) < rank(a) ? b : a)));
  return [...new Set(names.map((row) => row.value.value))].sort();
}

function playModesIn(rows: readonly Row[]): string[] {
  const modes = rows.map((row) => PLAY_MODES[row.value.value.split("/").pop() ?? ""]);
  const known = [...new Set(modes.filter((mode) => mode !== undefined))].sort();
  return known.length > 0 ? ["any", ...known] : [];
}

// A release has a date for each platform and region: the first is the game's.
const firstDate = (rows: readonly Row[]) =>
  rows.map((row) => Date.parse(row.value.value)).sort((a, b) => a - b)[0];

// An item with nothing under a property is one nobody filled, not a game without genres.
const filled = (list: readonly string[]) => (list.length > 0 ? list : undefined);

function valuesIn(rows: readonly Row[], languages: readonly string[]): MetadataValues {
  const fields = groupBy(rows, (row) => row.field.value);
  const names = (field: string) => namesIn(fields.get(field) ?? [], languages);
  return {
    name: names("name")[0],
    releaseDate: firstDate(fields.get("releaseDate") ?? []),
    genres: filled(names("genres")),
    playModes: filled(playModesIn(fields.get("playModes") ?? [])),
    franchise: names("franchise")[0],
    developers: filled(names("developers")),
    publishers: filled(names("publishers")),
  };
}

function recordsIn(answer: unknown, languages: readonly string[]): MetadataRecord[] {
  const games = [...groupBy(rowsOf(answer), (row) => row.steam.value)];
  // An app id two items carry does not say which of them the game is.
  const certain = games.filter(([, rows]) => groupBy(rows, (row) => row.item.value).size === 1);
  return certain.map(([id, rows]) => ({
    ref: steamRef(Number(id)),
    values: valuesIn(rows, languages),
  }));
}

function languagesFrom(language: string): string[] {
  const tag = language.toLowerCase();
  if (!TAG.test(tag)) throw new RangeError(`Not a language tag: ${language}`);
  // `mul` holds the names written alike in every language, as most titles are.
  return [...new Set([tag, tag.replace(/-.*/, ""), "mul", "en"])];
}

function* pages(ids: readonly string[]) {
  for (let i = 0; i < ids.length; i += IDS_A_QUERY) yield ids.slice(i, i + IDS_A_QUERY);
}

/**
 * What Wikidata says of the Steam app ids asked: name, first release, genres, play modes, series,
 * developers and publishers. Refs of other stores have no record.
 * @throws RangeError when `language` is not a language tag.
 * @example
 * const wikidata = wikidataSource({
 *   ask: async (query) => {
 *     const answer = await fetch(`${WIKIDATA_ENDPOINT}?${new URLSearchParams({ query })}`, {
 *       headers: {
 *         accept: "application/sparql-results+json",
 *         // The service asks each client to name itself and say where to reach its author.
 *         "user-agent": "my-tool/1.0 (contact)",
 *       },
 *     });
 *     if (!answer.ok) throw new Error(`Wikidata answered ${answer.status}`);
 *     return answer.json();
 *   },
 * });
 */
export function wikidataSource({ ask, language = "en" }: WikidataOptions): MetadataSource {
  const languages = languagesFrom(language);
  return {
    origin: ORIGIN,
    async records(refs) {
      const steam = refs.filter((ref) => ref.store === "steam" && STEAM_ID.test(ref.id));
      const ids = [...new Set(steam.map((ref) => ref.id))];
      const found: MetadataRecord[] = [];
      for (const page of pages(ids))
        found.push(...recordsIn(await ask(queryFor(page, languages)), languages));
      return found;
    },
  };
}
