// The fields a source may fill, each named as the `game.` field of game-criteria it is read as.

/** What a source says of a game. A field left out is not known; an empty list is a known none. */
export interface MetadataValues {
  readonly name?: string;
  /** In milliseconds since the epoch. */
  readonly releaseDate?: number;
  readonly metacritic?: number;
  /** Positive reviews, from 0 to 100. */
  readonly reviewPercent?: number;
  readonly genres?: readonly string[];
  readonly storeCategories?: readonly string[];
  readonly storeCategoryIds?: readonly string[];
  readonly storeTags?: readonly string[];
  /** `any`, `single`, `multi`, `coop`, `online`, `local`, `local_coop` or `local_versus`. */
  readonly playModes?: readonly string[];
  /** With any support, as BCP 47 tags; the next three by the kind of it. */
  readonly languages?: readonly string[];
  readonly interfaceLanguages?: readonly string[];
  readonly audioLanguages?: readonly string[];
  readonly subtitleLanguages?: readonly string[];
  readonly franchise?: string;
  readonly developers?: readonly string[];
  readonly publishers?: readonly string[];
}

/** The name of a field. */
export type MetadataField = keyof MetadataValues;

type Kind = "text" | "time" | "number" | "percentage" | "list";

const KINDS: Readonly<Record<MetadataField, Kind>> = {
  name: "text",
  releaseDate: "time",
  metacritic: "number",
  reviewPercent: "percentage",
  genres: "list",
  storeCategories: "list",
  storeCategoryIds: "list",
  storeTags: "list",
  playModes: "list",
  languages: "list",
  interfaceLanguages: "list",
  audioLanguages: "list",
  subtitleLanguages: "list",
  franchise: "text",
  developers: "list",
  publishers: "list",
};

/** The fields, in the order game-criteria lists them. */
export const METADATA_FIELDS = Object.keys(KINDS) as readonly MetadataField[];

const text = (value: unknown) => (typeof value === "string" && value.trim()) || undefined;

const number = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) ? value : undefined;

const within = (value: number | undefined) =>
  value !== undefined && value >= 0 && value <= 100 ? value : undefined;

// A list of nothing but blanks says nothing, unlike one given empty.
function list(value: unknown): readonly string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const items = [...new Set(value.map(text).filter((item) => item !== undefined))];
  return items.length > 0 || value.length === 0 ? items : undefined;
}

const READ: Readonly<Record<Kind, (value: unknown) => unknown>> = {
  text,
  // Platforms and databases write 0 for a date they do not have.
  time: (value) => number(value) || undefined,
  number,
  percentage: (value) => within(number(value)),
  list,
};

/** The values that hold something their field can be, trimmed, each item of a list once. */
export function knownValues(values: MetadataValues): MetadataValues {
  const read = METADATA_FIELDS.map((field) => [field, READ[KINDS[field]](values[field])] as const);
  return Object.fromEntries(read.filter(([, value]) => value !== undefined));
}
