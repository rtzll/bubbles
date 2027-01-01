import { Effect, Schema } from "effect"
import { Command } from "effect/ui"
import { HtmlFiles } from "effect/ui/html"
import { Chat } from "./chat"
import { Format } from "./state"
import { draw, layout, type Scene } from "./render"

// A long pause needs just one frame. Only sample motion during typing and arrivals.
export function frames(scene: Pick<Scene, "chat" | "duration"> & { boxes: readonly { at: number; me: boolean }[] }) {
  const times = new Set([0])
  for (const { at, me } of scene.boxes.slice(1)) {
    if (!me && scene.chat.typing) {
      for (let t = at - 800; t < at; t += 100) times.add(t)
    }
    for (const offset of [0, 50, 100, 160, 230]) times.add(at + offset)
  }
  // GIF stores centiseconds. Round boundaries so errors never accumulate across frames.
  const boundary = (ms: number) => Math.round(ms / scene.chat.speed / 10) * 10
  return [...times]
    .sort((a, b) => a - b)
    .map((at, i, sorted) => ({
      at,
      delay: boundary(sorted[i + 1] ?? scene.duration) - boundary(at),
    }))
}

export class ExportFailed extends Schema.TaggedError<ExportFailed, { readonly brand: unique symbol }>()(
  "ExportFailed",
  { reason: Schema.String },
) {}

const failed = (kind: typeof Format.Type) =>
  new ExportFailed({
    reason:
      kind === "copy"
        ? "Couldn’t copy. Try downloading a PNG instead."
        : "Couldn’t create the " + kind.toUpperCase() + ".",
  })

const gif = Effect.fn("Bubbles.gif")(function* (canvas: HTMLCanvasElement, scene: Scene) {
  const { GIFEncoder, quantize, applyPalette } = yield* Effect.tryPromise({
    try: () => import("gifenc"),
    catch: () => failed("gif"),
  })
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!
  const encoder = yield* Effect.try({ try: () => GIFEncoder(), catch: () => failed("gif") })
  const scale = Math.min(2, 1700 / scene.height)
  for (const [i, { at, delay }] of frames(scene).entries()) {
    yield* Effect.try({
      try: () => {
        draw(canvas, scene, at, scale)
        const { width, height } = canvas
        const { data } = ctx.getImageData(0, 0, width, height)
        const palette = quantize(data, 256)
        encoder.writeFrame(applyPalette(data, palette), width, height, { palette, delay, repeat: 0 })
      },
      catch: () => failed("gif"),
    })
    // Hand the event loop back between batches of frames, so the page stays responsive.
    if (i % 3 === 0) yield* Effect.yieldNow
  }
  return yield* Effect.try({
    try: () => {
      encoder.finish()
      return new Blob([encoder.bytes()], { type: "image/gif" })
    },
    catch: () => failed("gif"),
  })
})

// ClipboardItem accepts a pending Blob, so write can start in the original click.
function png(canvas: HTMLCanvasElement, scene: Scene) {
  return new Promise<Blob>((resolve, reject) => {
    draw(canvas, scene, scene.duration, Math.min(3, 8000 / scene.height))
    canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error("Couldn’t create the PNG."))))
  })
}

const exportChat = Effect.fn("Bubbles.export")(function* (chat: Chat, kind: typeof Format.Type) {
  const scene = yield* Effect.try({ try: () => layout(chat), catch: () => failed(kind) })
  if (scene.height > (kind === "gif" ? 2400 : 8000)) {
    return yield* new ExportFailed({ reason: "This conversation is too tall. Try fewer messages or smaller text." })
  }
  const canvas = document.createElement("canvas")
  if (kind === "copy") {
    yield* Effect.tryPromise({
      try: () => navigator.clipboard.write([new ClipboardItem({ "image/png": png(canvas, scene) })]),
      catch: () => failed(kind),
    })
    return "Image copied"
  }
  const blob = yield* kind === "gif"
    ? gif(canvas, scene)
    : Effect.tryPromise({ try: () => png(canvas, scene), catch: () => failed(kind) })
  yield* HtmlFiles.download(new File([blob], "bubbles." + kind, { type: blob.type })).pipe(
    Effect.catchDefect(() =>
      Effect.fail(new ExportFailed({ reason: "Couldn’t download the " + kind.toUpperCase() + "." })),
    ),
  )
  return kind.toUpperCase() + " downloaded"
})

export class Share extends Command.Service<Share>()("Bubbles/Export", {
  args: { chat: Chat, kind: Format },
  success: Schema.String,
  error: ExportFailed,
}) {
  static readonly layer = this.toLayer(({ chat, kind }) => exportChat(chat, kind))
}
