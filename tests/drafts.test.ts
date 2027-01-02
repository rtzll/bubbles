import { expect, test } from "bun:test"
import { Effect, Stream } from "effect"
import { KeyValueStore } from "effect/persistence"
import { defaults, initial } from "../src/chat"
import { draftKey, loadLibrary, saveChanges } from "../src/drafts"
import { requiredAt } from "./requiredAt"

test("the schema store round-trips the current selection and edits", () =>
  Effect.gen(function* () {
    expect(yield* loadLibrary).toEqual(defaults)
    const edited = { current: 1, drafts: defaults.drafts.map(chat => ({ ...chat, stamp: "Friday" })) }
    yield* Stream.runDrain(saveChanges(Stream.make(edited)))
    expect(yield* loadLibrary).toEqual(edited)
  }).pipe(Effect.provide(KeyValueStore.layerMemory), Effect.runPromise))

test("a broken current entry does not hide a valid older draft", () =>
  Effect.gen(function* () {
    const store = yield* KeyValueStore.KeyValueStore
    const saved = { ...initial, stamp: "Keep me" }
    yield* store.set("bubbles.chat.v1", JSON.stringify(saved))
    for (const invalid of ["{", "null", JSON.stringify({ ...defaults, current: 42 })]) {
      yield* store.set(draftKey, invalid)
      const restored = yield* loadLibrary
      expect(restored.drafts[restored.current]).toEqual(saved)
    }
  }).pipe(Effect.provide(KeyValueStore.layerMemory), Effect.runPromise))

const blocked = KeyValueStore.layerStorage(() => ({
  length: 0,
  key: () => null,
  removeItem: () => {},
  clear: () => {},
  getItem: () => {
    throw new Error("Disabled")
  },
  setItem: () => {
    throw new Error("Full")
  },
}))

test("blocked storage still opens the editor and warns once for repeated write failures", () =>
  Effect.gen(function* () {
    expect(yield* loadLibrary).toEqual(defaults)
    const notices = yield* Stream.runCollect(saveChanges(Stream.make(defaults, defaults)))
    expect(notices).toHaveLength(1)
    expect(requiredAt(notices, 0).text).toContain("Couldn’t save")
  }).pipe(Effect.provide(blocked), Effect.runPromise))
