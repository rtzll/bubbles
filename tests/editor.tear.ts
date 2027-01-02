import { assert, choice, expect, host, test } from "@anomaly/tear/mbt"
import { Effect, Stream } from "effect"
import { KeyValueStore } from "effect/persistence"
import { Story } from "effect/ui/testing"
import { App } from "../src/app"
import { type Chat, defaults, examples, timeline } from "../src/chat"
import { loadLibrary, saveChanges } from "../src/drafts"
import { current, Msg, type State } from "../src/state"
import { requiredAt } from "./requiredAt"

// The real reducer over a store that can fill up at any moment, with playback
// driven by explicit frames and reloads at any point.
type Action = { op: "send"; msg: typeof Msg.Type } | { op: "reload" } | { op: "storage" }

function open() {
  let value: string | undefined
  // `save` reports what the last action did to storage.
  const store: { full: boolean; save: "none" | "saved" | "failed" } = { full: false, save: "none" }
  const storage = KeyValueStore.layerStorage(() => ({
    length: value === undefined ? 0 : 1,
    key: () => null,
    removeItem: () => {},
    clear: () => {},
    getItem: (key: string) => (key === "bubbles.studio.v4" ? (value ?? null) : null),
    setItem: (_, next) => {
      if (store.full) throw new Error("Full")
      value = next
    },
  }))
  const read = () => Effect.runSync(loadLibrary.pipe(Effect.provide(storage)))
  const mount = () => Story.start(App, read())
  const save = (library: State["library"]) =>
    Effect.runSync(Stream.runCollect(saveChanges(Stream.make(library))).pipe(Effect.provide(storage)))
  return { store, read, mount, save, story: mount() }
}

type Harness = ReturnType<typeof open>
const observe = (app: Harness) => ({
  full: app.store.full,
  save: app.store.save,
  stored: app.read(),
  model: app.story.model,
})
type Snapshot = ReturnType<typeof observe>

const bubbles = host<Harness, Action, void, Snapshot>({
  open,
  observe,
  act(app, action) {
    app.store.save = "none"
    if (action.op === "storage") app.store.full = !app.store.full
    else if (action.op === "reload") app.story = app.mount()
    else {
      const before = app.story.model.library
      // Exports, focus and notice timers stay pending, so input can overtake them.
      for (const { command } of app.story.current.pending) app.story.keepPending(command)
      app.story.send(action.msg)
      const after = app.story.model.library
      if (after !== before) app.store.save = app.save(after).length > 0 ? "failed" : "saved"
    }
  },
})

function messages(s: State): (typeof Msg.Type)[] {
  const chat = current(s)
  const ids = [...new Set([chat.lines[0]?.id, chat.lines.at(-1)?.id])].filter(id => id !== undefined)
  const { duration } = timeline(chat)
  return [
    Msg.Choose({ index: 0 }),
    Msg.Choose({ index: defaults.drafts.length - 1 }),
    Msg.Add({ index: 0, me: false }),
    Msg.Add({ index: chat.lines.length, me: true }),
    Msg.Reset({ focus: true }),
    Msg.Stamp({ focus: false }),
    Msg.Change({ patch: { dark: !chat.dark } }),
    Msg.Change({ patch: { speed: chat.speed === 2 ? 0.5 : 2 } }),
    Msg.Change({ patch: { stamp: "Friday" } }),
    Msg.Play(),
    Msg.Stop(),
    Msg.Tick({ delta: 16 }),
    Msg.Tick({ delta: 60_000 }),
    Msg.Seek({ time: duration / 2 }),
    Msg.Seek({ time: duration - 1 }),
    Msg.Seek({ time: duration }),
    Msg.OpenExport(),
    Msg.CloseExport(),
    Msg.Export({ kind: "png" }),
    Msg.Notice({ text: "PNG downloaded" }),
    Msg.Dismiss(),
    ...(s.previous ? [Msg.Undo({ focus: true })] : []),
    ...ids.flatMap(id => [
      Msg.Write({ id, text: "hi 👩🏽‍🚀" }),
      Msg.Write({ id, text: " " }),
      Msg.Swap({ id }),
      Msg.Remove({ id, focus: "previous" }),
      Msg.Remove({ id, focus: null }),
      Msg.Move({ id, index: 0, flip: false }),
      Msg.Move({ id, index: chat.lines.length - 1, flip: true }),
    ]),
  ]
}

const byId = (chat: Chat) => chat.lines.map(l => [l.id, l.text] as const).sort((a, b) => a[0] - b[0])

type Last = { before: Snapshot; action: Action } | null
export default test<Action, { last: Last }, { bubbles: typeof bubbles }>({
  id: "editor-playback-and-drafts",
  maxSteps: 40,
  hosts: { bubbles },
  state: () => ({ last: null }),
  choices({ snapshots: { bubbles: s } }) {
    const actions: Action[] = [{ op: "storage" }, { op: "reload" }]
    for (const msg of messages(s.model)) actions.push({ op: "send", msg })
    return actions.map(a => choice(a))
  },
  act({ state, hosts, snapshots }, action) {
    state.last = { before: snapshots.bubbles, action }
    hosts.bubbles.send(action)
  },
  check(ctx) {
    const {
      state: { last },
      snapshots: { bubbles: s },
    } = ctx
    const { model } = s
    for (const library of [model.library, s.stored]) {
      assert(library.drafts.length === examples.length, "every example keeps its draft")
      for (const chat of library.drafts) {
        assert(new Set(chat.lines.map(l => l.id)).size === chat.lines.length, "message ids are unique")
      }
    }
    if (model.playing) assert(model.time !== null, "playback has a position")
    if (model.time !== null) {
      assert(model.time >= 0 && model.time < timeline(current(model)).duration, "position is on the timeline")
    }
    if (!last) return
    const { before, action } = last
    if (action.op !== "send") {
      expect(s.stored, "reloads and quota changes never write").toEqual(before.stored)
      if (action.op === "reload") {
        expect(model.library, "a reload shows the saved drafts").toEqual(before.stored)
        assert(model.time === null && !model.playing && !model.previous, "a reload starts at rest")
      }
      return
    }
    if (s.save === "saved") {
      ctx.collect("saved")
      expect(s.stored, "the saved drafts match the editor").toEqual(model.library)
    } else {
      expect(s.stored, "a failed or unneeded save leaves storage alone").toEqual(before.stored)
      if (s.save === "failed") ctx.collect("save failed")
      else expect(model.library, "every change is saved").toEqual(before.model.library)
    }
    const { msg } = action
    const chat = current(before.model)
    if (msg._tag !== "Choose") {
      for (const [i, draft] of model.library.drafts.entries()) {
        if (i !== before.model.library.current) {
          expect(draft, "only the open draft changes").toEqual(requiredAt(before.model.library.drafts, i))
        }
      }
    }
    switch (msg._tag) {
      case "Remove":
        expect(model.previous, "a deletion can be undone").toEqual(chat)
        expect(current(model).lines, "remove only that message").toEqual(chat.lines.filter(l => l.id !== msg.id))
        break
      case "Move":
        expect(byId(current(model)), "reordering keeps every message").toEqual(byId(chat))
        expect(model.previous, "a move can be undone").toEqual(chat)
        break
      case "Reset":
        expect(current(model), "reset restores the example").toEqual(requiredAt(examples, model.library.current).chat)
        expect(model.previous, "a reset can be undone").toEqual(chat)
        break
      case "Undo":
        ctx.collect("undo")
        expect(current(model), "undo restores the previous chat").toEqual(before.model.previous!)
        break
      case "Change":
        if (before.model.previous) {
          ctx.collect("setting changed with undo available")
          expect(model.previous, "undo keeps the new setting").toEqual({ ...before.model.previous, ...msg.patch })
        }
        assert(model.time === before.model.time && model.playing === before.model.playing, "settings keep playback")
        break
      case "Tick": {
        if (!before.model.playing) {
          expect(model, "a late frame does nothing").toEqual(before.model)
          break
        }
        // Even a long gap after a hidden tab advances at most 100 ms of animation.
        const next = before.model.time! + Math.min(msg.delta, 100) * chat.speed
        const finished = next >= timeline(chat).duration
        expect(model.time, "playback advances at the chosen speed").toEqual(finished ? null : next)
        expect(model.playing, "the last frame stops playback").toEqual(!finished)
        if (finished) ctx.collect("playback finished")
        else if (msg.delta > 100) ctx.collect("long frame")
        break
      }
      case "Write":
      case "Swap":
      case "Add":
        assert(model.time === null && !model.playing, "editing stops playback")
        break
      default:
        // Other messages only need the shared invariants above.
        break
    }
  },
})
