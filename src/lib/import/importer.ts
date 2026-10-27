import type {ImportAction} from '../../types/import.js'
import type {EntityRef} from '../dependencies/entity-kinds.js'
import type {IdMap} from './id-map.js'

export type {ImportActionCounts} from '../../types/import.js'
export type {IdMap} from './id-map.js'

/** The engine's per-item result. `targetId` feeds the id-map. */
export type ImportOutcome = {
  action: ImportAction
  error?: string
  label?: string
  reason?: string
  sourceId?: string
  targetId?: string
}

/** The pure decision produced before any mutation. */
export type Decision<E> =
  | {existing: E; kind: 'reuse'; reason: string}
  | {existing: E; kind: 'update'}
  | {kind: 'create'}
  | {kind: 'skip'; reason: string}

/** A match index over the entities that already exist on the target hub. */
export type ExistingIndex<E> = {
  get(key: string): E | undefined
  /** A key that maps to more than one existing entity is ambiguous. */
  isAmbiguous(key: string): boolean
}

/**
 * The injected, side-effecting surface for one entity type. Wired by the
 * command layer from existing services so that `src/lib` never imports
 * `src/commands`. `create`/`update` receive the payloads built by the
 * definition; `list` returns the entities that already exist on the hub.
 */
export type ImporterTransport<E extends {id: string}, C = unknown, U = unknown> = {
  create(input: C): Promise<E>
  list(): Promise<E[]>
  update(input: U): Promise<E>
}

/** The shared, mutable state threaded through a single import run. */
export type ImportContext<E> = {
  cache: Map<string, ImportOutcome>
  dryRun: boolean
  idMap: IdMap
  importAmbiguous: Set<string>
  index: ExistingIndex<E>
  /** When true, a `create`/`update` decision is never applied — only matched/reused ids are recorded. */
  resolveOnly?: boolean
  /** The dependency references of an item that could not be resolved; any such item is skipped, never imported. */
  unresolved?(item: unknown): EntityRef[]
}

/**
 * A declarative, mostly-pure description of how one entity type is imported.
 * `I` is the parsed import item, `E` the existing entity, `C`/`U` the create and
 * update payloads. The engine owns the cross-cutting mechanics (de-duplication,
 * the decision, dry-run, counts, id-map); the definition supplies the
 * entity-specific, mostly-pure parts.
 */
export type ImporterDefinition<I, E extends {id: string}, C = unknown, U = unknown> = {
  buildCreate(item: I): C
  buildUpdate(item: I, existing: E): U
  /**
   * Optional override; when absent the engine uses update-on-match, create-when-absent.
   * `resolveOnly` is true when the run only matches/records ids (no `--with-dependencies`),
   * letting a definition relax mutation-only guards it wouldn't apply anyway.
   */
  decide?(item: I, existing: E | undefined, index: ExistingIndex<E>, resolveOnly?: boolean): Decision<E>
  /**
   * Optional override for finding this item's dependency references; when absent, callers walk the
   * item's own object structure directly (`collectReferences`). Needed for items that hold references
   * inside a nested, serialised-JSON string field (e.g. a flow's `flow` property) rather than as plain
   * object properties.
   */
  dependencyReferences?(item: I): EntityRef[]
  /** The match key of an existing entity (must agree with `matchKey` for the same entity). */
  existingKey(entity: E): string
  kind: string
  label(item: I): string
  /** Optional custom existing-entity loader (e.g. per-parent scoping); default lists + indexes. */
  loadExisting?(items: I[], transport: ImporterTransport<E, C, U>): Promise<ExistingIndex<E>>
  /** The match key of an import item: label for most types, id for ai-models. */
  matchKey(item: I): string
  parse(contents: string): I[]
  /** Optional: true when a reference is reused as-is by its stable source id, so needs no id-map entry. */
  reusesReference?(item: I, ref: EntityRef): boolean
  /** The source-hub id recorded in the id-map; `undefined` for non-remappable types (ai-model). */
  sourceId(item: I): string | undefined
  transport: ImporterTransport<E, C, U>
}
