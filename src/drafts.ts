import { Effect, Layer, Option, Stream } from "effect"
import { KeyValueStore } from "effect/persistence"
import { Mount } from "effect/ui"
import { Chat, defaults, Library, migrateLibrary } from "./chat"
import { Msg } from "./state"

export const draftKey = "bubbles.studio.v4"

// Accessing localStorage itself can throw when storage is disabled.
export const browserStorage = Layer.unwrap(
  Effect.try({
    try: () => window.localStorage,
    catch: cause => new KeyValueStore.KeyValueStoreError({ method: "open", message: "Storage blocked", cause }),
  }).pipe(
    Effect.match({
      onSuccess: storage => KeyValueStore.layerStorage(() => storage),
      onFailure: () => KeyValueStore.layerMemory,
    }),
  ),
)

const libraries = Effect.map(KeyValueStore.KeyValueStore, store => KeyValueStore.toSchemaStore(store, Library))
const versions = [
  [draftKey, defaults.drafts.length],
  ["bubbles.studio.v3", 6],
  ["bubbles.studio.v2", 7],
] as const

export const loadLibrary = Effect.gen(function* () {
  const saved = yield* libraries
  // Decode each version independently. A broken entry needn't hide an older draft.
  for (const [key, count] of versions) {
    const result = yield* saved.get(key).pipe(Effect.catchTag("SchemaError", () => Effect.succeedNone))
    if (Option.isNone(result)) continue
    const library = result.value
    if (library.drafts.length !== count || !library.drafts[library.current]) continue
    return key === draftKey ? library : migrateLibrary(library)
  }

  // Keep an edited v1 draft, but retire the original demo.
  const legacy = KeyValueStore.toSchemaStore(yield* KeyValueStore.KeyValueStore, Chat)
  const old = yield* legacy.get("bubbles.chat.v1").pipe(Effect.catchTag("SchemaError", () => Effect.succeedNone))
  if (Option.isSome(old)) {
    const text = old.value.lines.map(l => l.text).join("")
    const checksum = Array.from(text).reduce((n, c) => (n * 31 + c.codePointAt(0)!) >>> 0, 0)
    if (checksum !== 1123604989) {
      return { current: defaults.drafts.length - 1, drafts: [...defaults.drafts.slice(0, -1), old.value] }
    }
  }
  return defaults
}).pipe(Effect.catchTag("KeyValueStoreError", () => Effect.succeed(defaults)))

// Create the schema store once per mount. Warn once per run of failed writes.
export const saveChanges = (changes: Stream.Stream<Library>) =>
  Stream.fromEffect(libraries).pipe(
    Stream.flatMap(store => changes.pipe(Stream.mapEffect(library => Effect.isFailure(store.set(draftKey, library))))),
    Stream.changes,
    Stream.filter(failed => failed),
    Stream.map(() => Msg.Notice({ text: "Couldn’t save changes in this browser." })),
  )

export const Save = Mount.makeStream("Drafts", { args: { library: Library } }, (_: HTMLElement, __, changes) =>
  saveChanges(
    changes.pipe(
      // The first value came from storage. Wait for an edit before writing it back.
      Stream.drop(1),
      Stream.map(({ library }) => library),
    ),
  ),
)
