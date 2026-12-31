# @open-gaming-tools/game-metadata

[![CI](https://github.com/open-gaming-tools/game-metadata/actions/workflows/ci.yml/badge.svg)](https://github.com/open-gaming-tools/game-metadata/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/@open-gaming-tools/game-metadata?logo=npm&color=cb3837)](https://www.npmjs.com/package/@open-gaming-tools/game-metadata)

What several sources say of a game, as one record: its name, release date, genres, tags, play modes,
languages, series, developers, publishers and scores. Each value says which source it came from, and
a field no source knows is left out, never guessed. A game added by hand gets what is known of its
store app, through [game-identity](https://github.com/open-gaming-tools/game-identity).

Data and functions only. The package reads no storage, network or clock and keeps no state: the
records come from the caller, and so does the request to Wikidata, the one source it knows how to
read.

## Install

```bash
pnpm add @open-gaming-tools/game-metadata
```

Its only dependency is `@open-gaming-tools/game-identity`. ESM and CJS builds, each with its type
declarations, targeting ES2020 with no platform API, so it works the same in Node, a browser or an
embedded web view.

## Quick start

```ts
import { sourceFromGroups, steamRef } from "@open-gaming-tools/game-identity";
import { cellsOf, metadataReader, sourceFromRecords } from "@open-gaming-tools/game-metadata";

const steam = steamRef(367520);
const shortcut = { store: "shortcut", id: "2789563201" };

const reader = metadataReader({
  // The first source that knows a field wins.
  sources: [
    sourceFromRecords({ source: "my edits" }, [
      { ref: shortcut, values: { name: "Hollow Knight (GOG)" } },
    ]),
    sourceFromRecords({ source: "store" }, [
      { ref: steam, values: { name: "Hollow Knight", genres: ["Action", "Adventure"] } },
    ]),
  ],
  identities: sourceFromGroups([{ origin: { source: "my links" }, refs: [steam, shortcut] }]),
});

const { games, failed } = await reader.read([shortcut]);
games[0].values.name; // { value: "Hollow Knight (GOG)", origin: { source: "my edits" }, ref: {…} }
games[0].values.genres; // { value: ["Action", "Adventure"], origin: { source: "store" }, ref: {…} }
cellsOf(games[0]); // { "game.name": "Hollow Knight (GOG)", "game.genres": ["Action", "Adventure"] }
failed; // the sources that gave no answer, each with its error
```

## Wikidata

`wikidataSource` asks [Wikidata](https://www.wikidata.org) about Steam app ids. It needs no key; the
caller sends the query, so the time-out, the cache and the headers are the caller's.

```ts
import { WIKIDATA_ENDPOINT, wikidataSource } from "@open-gaming-tools/game-metadata";

const wikidata = wikidataSource({
  language: "en-NZ",
  async ask(query) {
    const answer = await fetch(`${WIKIDATA_ENDPOINT}?${new URLSearchParams({ query })}`, {
      headers: { accept: "application/sparql-results+json", "user-agent": "my-tool/1.0 (contact)" },
    });
    if (!answer.ok) throw new Error(`Wikidata answered ${answer.status}`);
    return answer.json();
  },
});
```

It fills the name, the first release date, genres, play modes, series, developers and publishers.
Wikidata's data is under [CC0](https://www.wikidata.org/wiki/Wikidata:Licensing), which each value's
`origin` says. Its service asks each client to
[name itself](https://foundation.wikimedia.org/wiki/Policy:Wikimedia_Foundation_User-Agent_Policy)
and, when it answers 429, to wait as long as the `Retry-After` header says.

## What it has

- **The fields:** `MetadataValues` and `METADATA_FIELDS`, 16 fields with the names and types of
  [game-criteria](https://github.com/open-gaming-tools/game-criteria). `cellsOf` gives them under its
  ids, to spread in a row of its snapshot.
- **The port:** `MetadataSource`, which anything that knows games answers with records;
  `sourceFromRecords` answers it from records in hand.
- **The reader:** `metadataReader` asks each source once a read, joins the refs of one game, and
  names the sources that failed next to what the others said. `order` puts other sources first for
  a field.
- **The join alone:** `metadataFrom`, for records and identities already in hand.

## Limits

- Lists are never mixed: the genres of a game are one source's. Sources word them differently
  (`Action` in a store, `action-adventure game` in Wikidata), and the package does not translate
  between them.
- A blank text, a number out of its range or a date of 0 reads as not known. An empty list is a
  known none.
- Two games are the same only when `identities` says so. Names are never compared.
- Wikidata is read for Steam app ids only. A game it does not list, or an id two of its items carry,
  has no record; publishers are those of every platform and region. A release date counts only when
  it is known to the day, so a game listed with just a month or a year has none. Each query asks
  about up to 100 ids, one query after the other, and a read fails when one of them does.
- Prices, compatibility ratings, playtime and anything of an account are not metadata here.

## Versions

The package is in `0.x`: a minor version may change the API, and the CHANGELOG says how. Bugs and
requests go to the [issues](https://github.com/open-gaming-tools/game-metadata/issues).

## License

MIT. The package holds no game data.
