/**
 * OGT Game Metadata: what several sources say of a game as one record, with the origin of each
 * value. No storage, network, clock, UI or registry.
 * @packageDocumentation
 */

export { METADATA_FIELDS, type MetadataField, type MetadataValues } from "./fields";
export {
  type AskedGame,
  cellsOf,
  type GameMetadata,
  type MetadataRecord,
  metadataFrom,
  type OriginRecords,
  type OriginValue,
  type SourceOrder,
} from "./metadata";
export {
  type FailedSource,
  type MetadataAnswer,
  type MetadataReader,
  type MetadataReaderOptions,
  type MetadataSource,
  metadataReader,
  sourceFromRecords,
} from "./reader";
export { WIKIDATA_ENDPOINT, type WikidataOptions, wikidataSource } from "./wikidata";
