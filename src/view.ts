import { Effect, Schema, Stream } from "effect"
import { Component, Mount } from "effect/ui"
import {
  ArrowLeftRight, ChevronLeft, ChevronRight, Clock, Copy, Download,
  FileImage, Film, MessageCircleMore, Moon, Pause, Play, Plus, RotateCcw, Sun, Trash2, Undo2, X, type IconNode,
} from "lucide"
import { type H, State, Msg, Format, current, field } from "./state"
import { Chat, type Line, examples, sameChat, timeline } from "./chat"
import { draw, layout, width, type Scene } from "./render"
import { Drag } from "./drag"
import { Save } from "./drafts"
import { Share } from "./export"

const Center = Mount.make("CenterExample", { args: { index: Schema.Number } },
  (strip: HTMLDivElement, _, changes) => {
    function center(thumb: HTMLElement, behavior: ScrollBehavior) {
      strip.scrollTo({ left: thumb.offsetLeft + (thumb.offsetWidth - strip.clientWidth) / 2, behavior })
    }
    const resize = new ResizeObserver(() => {
      const selected = strip.querySelector('[aria-current="true"]')?.parentElement
      if (selected) center(selected, "instant")
    })
    resize.observe(strip)
    let mounted = false
    return Stream.runForEach(changes, ({ index }) => Effect.sync(() => {
      const thumb = strip.children[index] as HTMLElement
      if (!thumb) return
      center(thumb, mounted ? "auto" : "instant")
      mounted = true
      if (strip.querySelector(":focus-visible")) {
        thumb.querySelector("button")?.focus({ preventScroll: true })
      }
    })).pipe(Effect.ensuring(Effect.sync(() => resize.disconnect())), Effect.as(Component.noop))
  },
)

const Paint = Mount.make("Paint", { args: { chat: Chat, time: State.fields.time, small: Schema.Boolean } },
  (canvas: HTMLCanvasElement, _, changes) => {
    let scene: Scene
    let editing = false
    let time: number
    let top = 0
    const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)")
    const sheet = canvas.parentElement!
    // Keep the full sheet for layout and hit testing, but only rasterize a window
    // around the viewport. Redraw on scroll only when it moves into a new section.
    function paint(scrolling = false) {
      const ratio = canvas.clientWidth / width
      if (!ratio) return
      const height = Math.min(scene.height, Math.max(4000, Math.ceil(innerHeight / ratio) + 2000))
      const max = scene.height - height
      const start = max ? Math.floor(-sheet.getBoundingClientRect().top / ratio / 1000) * 1000 - 1000 : 0
      const offset = Math.max(0, Math.min(start, max))
      if (scrolling && top === offset) return
      top = offset
      sheet.style.aspectRatio = max ? width + " / " + scene.height : ""
      canvas.style.position = max ? "absolute" : ""
      canvas.style.top = max ? units(top) : ""
      canvas.style.height = max ? units(height) : ""
      const scale = Math.min(ratio * Math.max(2, devicePixelRatio), 8000 / height)
      draw(canvas, scene, time, scale, !reducedMotion.matches, top, height)
    }
    const scroll = () => paint(true)
    const resize = () => paint()
    const cleanup = Effect.sync(() => {
      window.removeEventListener("scroll", scroll)
      window.removeEventListener("resize", resize)
    })
    return Stream.runForEach(changes, ({ chat, small, time: position }) => Effect.sync(() => {
      const editable = !small && position === null
      if (scene?.chat !== chat || editing !== editable) {
        if (!small && !scene) window.addEventListener("resize", resize)
        const wasTall = scene?.height > 4000
        editing = editable
        scene = layout(chat, editing)
        if (!small && !editing && chat.lines.some(l => !l.text.trim())) {
          scene = { ...scene, height: Math.max(scene.height, layout(chat, true).height) }
        }
        if (editing) positionFields(sheet, scene)
        if (!small && wasTall !== (scene.height > 4000)) {
          if (scene.height > 4000) window.addEventListener("scroll", scroll)
          else window.removeEventListener("scroll", scroll)
        }
      }
      time = position ?? scene.duration
      // Show the opening messages instead of shrinking a long draft to a sliver.
      if (small) draw(canvas, scene, time, 0.6, false, 0, Math.min(500, scene.height))
      else paint()
    })).pipe(Effect.ensuring(cleanup), Effect.as(Component.noop))
  },
)

function icon(h: H, paths: IconNode, size = 17) {
  return h.svg.attrs({
    viewBox: "0 0 24 24", width: String(size), height: String(size), stroke: "currentColor",
    fill: paths === Play || paths === Pause ? "currentColor" : "none",
    "stroke-width": "1.85", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true",
  }).children(paths.map(([tag, props]) => h[tag as "path"].attrs(
    Object.fromEntries(Object.entries(props).map(([k, v]) => [k, String(v)])),
  )))
}

const change = (patch: Partial<Omit<Chat, "lines">>) => Msg.Change({ patch })

function tool(h: H, label: string, paths: IconNode, action: typeof Msg.Type) {
  return h.button.class("tool").attrs({ "aria-label": label, title: label })
    .on("click", action).children(icon(h, paths))
}

function exportOption(h: H, label: string, paths: IconNode, kind: typeof Format.Type) {
  return h.button.attrs({ popovertarget: "formats", popovertargetaction: "hide" })
    .on("click", Msg.Export({ kind })).children(icon(h, paths, 16), label)
}

function toolbar(h: H, s: State) {
  const chat = current(s)
  const color = chat.green ? "Switch to blue bubbles" : "Switch to green bubbles"
  return h.header.children(
    h.h1.key("title").children(h.img.attrs({ src: import.meta.env.BASE_URL + "bubbles.svg", alt: "", width: "21", height: "20" }), "Bubbles"),
    s.previous ? tool(h, "Undo", Undo2, Msg.Undo()).key("undo") : null,
    !chat.stamp && chat.lines.length ? tool(h, "Add timestamp", Clock, change({ stamp: "Today" })).key("stamp") : null,
    h.label.key("size").class("select size").attr("title", "Text size").children("Aa",
      h.select.attr("aria-label", "Text size").value(String(chat.size))
        .on("change", ({ value }) => change({ size: Number(value) }))
        .children(Array.from({ length: 10 }, (_, i) =>
          h.option.attr("value", String(i + 14)).children((i + 14) + " px"))),
    ),
    h.button.key("color").class("tool").attrs({ "aria-label": color, title: color })
      .on("click", change({ green: !chat.green }))
      .children(h.span.class("swatch", chat.green ? "green" : "")),
    tool(h, chat.dark ? "Light mode" : "Dark mode", chat.dark ? Sun : Moon, change({ dark: !chat.dark })).key("theme"),
  )
}

function controls(h: H, s: State) {
  const chat = current(s)
  const empty = !chat.lines.some(l => l.text.trim())
  const playing = s.time !== null
  const busy = h.isRunning(Share)
  const duration = playing ? timeline(chat).duration : 0
  const playLabel = s.playing ? "Pause" : "Play"
  return h.div.class("controls").children(
    h.button.key("play").class("play").attr("aria-label", playLabel).disabled(empty).on("click", Msg.Play())
      .children(icon(h, s.playing ? Pause : Play, 13), h.span.children(playLabel)),
    !playing ? h.button.key("add").on("click", Msg.Add({ index: chat.lines.length, me: !chat.lines.at(-1)?.me }))
      .children(icon(h, Plus), "Add message") : null,
    playing ? [
      h.input.key("scrubber").attrs({ type: "range", min: "0", max: String(duration), "aria-label": "Playback position" })
        .style({ "--progress": (s.time ?? 0) * 100 / duration + "%" })
        .value(String(s.time)).on("input", ({ value }) => Msg.Seek({ time: Number(value) })),
      h.label.key("speed").class("select speed").attr("title", "Playback speed").children(chat.speed + "×",
        h.select.attr("aria-label", "Playback speed").value(String(chat.speed))
          .on("change", ({ value }) => change({ speed: Number(value) }))
          .children([0.5, 1, 1.5, 2].map(n => h.option.attr("value", String(n)).children(n + "×")))),
      tool(h, "Typing dots", MessageCircleMore, change({ typing: !chat.typing })).key("typing")
        .attr("aria-pressed", chat.typing ? "true" : "false"),
      tool(h, "Stop playback", X, Msg.Stop()).key("stop"),
    ] : null,
    h.button.key("export").class("primary export").attr("popovertarget", "formats").disabled(empty || busy)
      .children(h.span.children(busy ? "Exporting…" : "Export"), icon(h, Download, 15)),
    h.div.key("formats").id("formats").class("menu").attr("popover", "auto").children(
      exportOption(h, "Copy image", Copy, "copy"),
      exportOption(h, "Download PNG", FileImage, "png"),
      exportOption(h, "Animated GIF", Film, "gif"),
    ),
  )
}

const units = (n: number) => n * 100 / width + "cqw"

// Place the editable fields from the same measurements as the canvas.
function positionFields(sheet: HTMLElement, scene: Scene) {
  sheet.style.setProperty("--size", units(scene.chat.size))
  sheet.style.setProperty("--leading", units(scene.leading))
  sheet.querySelectorAll<HTMLElement>(".bubble").forEach((field, i) => {
    const { x, y, w, h } = scene.boxes[i]
    Object.assign(field.style, { left: units(x), top: units(y), width: units(w), height: units(h) })
  })
}

function bubble(h: H, { id, me, text }: Line, index: number) {
  const swap = Msg.Swap({ id })
  const remove = Msg.Remove({ id })
  return h.div.class("bubble", me ? "me" : "them").key(String(id))
    .children(
      h.textarea.ref(field(id)).attrs({
        "data-id": String(id), "aria-label": "Message " + (index + 1), spellcheck: "false",
        rows: "1", maxlength: "2000", "aria-description": "Click to edit or drag to move",
      }).value(text)
        .on("input", ({ value }) => Msg.Write({ id, text: value }))
        .on("keydown", e => {
          if (e.composing) return
          if (e.key === "Enter" && !e.shift) return Msg.Add({ index: index + 1, me })
          if (e.key === "/" && (e.ctrl || e.meta)) return swap
          if (e.key === "Backspace" && !text) return remove
          if (e.alt && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
            return Msg.Move({ id, index: index + (e.key === "ArrowUp" ? -1 : 1), flip: false })
          }
        }, { preventDefault: true }),
      h.div.class("inline-tools").children(
        tool(h, "Switch sender", ArrowLeftRight, swap),
        tool(h, "Delete message", Trash2, remove),
      ),
    )
}

function conversation(h: H, s: State) {
  const chat = current(s)
  return h.div.class("editor").children(
    h.div.key("sheet-" + s.library.current).class("sheet", chat.dark ? "dark" : "").onMount(Drag())
      .children(
        h.canvas.attr("aria-label", "Conversation").onMount(Paint({ chat, time: s.time, small: false })),
        s.time === null && chat.lines.length ? h.input.class("stamp", !chat.stamp ? "hidden-stamp" : "").attrs({ "aria-label": "Timestamp", maxlength: "26" })
          .value(chat.stamp).on("input", ({ value }) => change({ stamp: value })) : null,
        s.time === null ? chat.lines.map((line, i) => bubble(h, line, i)) : null,
        !chat.lines.length ? h.button.class("first").on("click", Msg.Add({ index: 0, me: true }))
          .children(icon(h, Plus), "Write your first message") : null,
      ),
    chat.lines.length ? controls(h, s) : null,
  )
}

function carousel(h: H, s: State) {
  const { drafts, current: index } = s.library
  const jump = (by: number) => Msg.Choose({ index: (index + by + drafts.length) % drafts.length })
  return h.nav.attr("aria-label", "Examples").children(
    tool(h, "Previous example", ChevronLeft, jump(-1)),
    h.div.class("strip").style({ "--index": String(index) }).onMount(Center({ index }))
      .on("keydown", e => e.key === "ArrowLeft" ? jump(-1) : e.key === "ArrowRight" ? jump(1) : undefined,
        { preventDefault: true })
      .children(drafts.map((chat, i) => {
        const { name, chat: original } = examples[i]
        const selected = i === index
        return h.div.key(name).class("example").children(
          h.button.class("thumb", chat.dark ? "dark" : "", !chat.lines.length ? "blank" : "")
            .attrs({ "aria-label": name, title: name, "aria-current": selected ? "true" : "false" })
            .on("click", Msg.Choose({ index: i })).children(
              chat.lines.length ? h.canvas.onMount(Paint({ chat, time: null, small: true })) : icon(h, Plus, 20),
            ),
          selected && !sameChat(chat, original)
            ? tool(h, "Reset " + name, RotateCcw, Msg.Reset()) : null,
        )
      })),
    tool(h, "Next example", ChevronRight, jump(1)),
  )
}

export function view(h: H, s: State) {
  return h.main.onMount(Save({ library: s.library })).children(
    h.section.class("stage").children(
      toolbar(h, s),
      conversation(h, s),
    ),
    carousel(h, s),
    h.div.class("toast").attr("role", "status").children(s.notice),
  )
}
