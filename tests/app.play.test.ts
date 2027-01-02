import { expect, test } from "bun:test"
import { Effect, Layer } from "effect"
import { KeyValueStore } from "effect/persistence"
import { TestClock } from "effect/testing"
import { HtmlLocator, HtmlPlay, TestAnimationFrames } from "effect/ui/html/testing"
import { TestHost } from "effect/ui/testing"
import { App } from "../src/app"
import { defaults, initial, timeline } from "../src/chat"
import { ExportFailed, Share } from "../src/export"
import { current, Msg } from "../src/state"
import { requiredAt } from "./requiredAt"

const host = Layer.mergeAll(
  TestHost.layer(),
  TestAnimationFrames.layer,
  KeyValueStore.layerMemory,
  TestClock.layer(),
  Share.toLayer(({ kind }) =>
    kind === "copy"
      ? Effect.fail(new ExportFailed({ reason: "Clipboard blocked" }))
      : Effect.sleep("1 second").pipe(Effect.as(kind.toUpperCase() + " downloaded")),
  ),
)
const button = (name: string) => HtmlLocator.role("button", { name })
const field = (n: number) => HtmlLocator.label("Message " + n)

test("inline editing, keyboard insertion, focus and undo work across templates", () =>
  Effect.gen(function* () {
    const play = yield* HtmlPlay.make(App, defaults)
    yield* play.type(field(1), "Hello")
    yield* play.keydown(field(1), "Enter")
    yield* play.expect(field(2)).toBeFocused()
    yield* play.type(field(2), "Again")
    yield* play.click(button("Next example"))
    yield* play.click(button("Previous example"))
    yield* play.expect(field(2)).toHaveValue("Again")
    yield* play.click(button("Reset Table for two"))
    expect(current(play.root.model()!)).toEqual(initial)
    yield* play.click(button("Undo"))
    yield* play.expect(field(1)).toHaveValue("Hello")
    yield* play.expect(field(2)).toHaveValue("Again")
  }).pipe(Effect.scoped, Effect.provide(host), Effect.runPromise))

test("only an active preview consumes animation frames", () =>
  Effect.gen(function* () {
    const play = yield* HtmlPlay.make(App, defaults)
    yield* play.click(button("Play"))
    yield* TestAnimationFrames.fire(32)
    yield* TestHost.settle
    expect(play.root.model()?.time).toBe(32)
    yield* play.click(button("Pause"))
    yield* TestAnimationFrames.fire(32)
    yield* TestHost.settle
    expect(play.root.model()?.time).toBe(32)
    yield* play.click(button("Stop playback"))
    expect(play.root.model()?.time).toBeNull()
    yield* play.expect(field(1)).toHaveValue(requiredAt(initial.lines, 0).text)
  }).pipe(Effect.scoped, Effect.provide(host), Effect.runPromise))

test("a long frame reaches the end exactly once and later frames stay idle", () =>
  Effect.gen(function* () {
    const play = yield* HtmlPlay.make(App, defaults)
    play.root.send(Msg.Seek({ time: timeline(initial).duration - 101 }))
    play.root.send(Msg.Play())
    yield* TestHost.settle
    yield* TestAnimationFrames.fire(60_000)
    yield* TestHost.settle
    expect(play.root.model()?.time).toBe(timeline(initial).duration - 1)
    yield* TestAnimationFrames.fire(1)
    yield* TestHost.settle
    expect(play.root.model()?.time).toBeNull()
    expect(play.root.model()?.playing).toBe(false)
    yield* TestAnimationFrames.fire(16)
    yield* TestHost.settle
    expect(play.root.model()?.time).toBeNull()
  }).pipe(Effect.scoped, Effect.provide(host), Effect.runPromise))

test("a failed copy can be retried as PNG and only the latest notice timer applies", () =>
  Effect.gen(function* () {
    const play = yield* HtmlPlay.make(App, defaults)
    const notice = HtmlLocator.role("status")
    play.root.send(Msg.Export({ kind: "copy" }))
    yield* play.expect(notice).toHaveText("Clipboard blocked")
    yield* TestClock.adjust("2 seconds")
    play.root.send(Msg.Export({ kind: "png" }))
    // Marked unavailable rather than disabled, so it keeps keyboard focus.
    yield* play.expect(button("Exporting…")).toHaveAttribute("aria-disabled", "true")
    yield* TestClock.adjust("1 second")
    yield* play.expect(button("Export")).toHaveAttribute("aria-disabled", false)
    yield* TestClock.adjust("2 seconds")
    yield* play.expect(notice).toHaveText("PNG downloaded")
    yield* TestClock.adjust("1 second")
    yield* play.expect(notice).toHaveText("")
  }).pipe(Effect.scoped, Effect.provide(host), Effect.runPromise))
