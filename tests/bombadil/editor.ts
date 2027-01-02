import { always, eventually, next } from "@antithesishq/bombadil"
import { actions, extract, getFingerprint, weighted } from "@antithesishq/bombadil/browser"
import { reload, scroll } from "@antithesishq/bombadil/browser/defaults/actions"
import type { Library } from "../../src/chat"

export * from "@antithesishq/bombadil/browser/defaults/properties"

const editor = extract(({ document, window, lastAction }) => {
  const tabs = [...document.querySelectorAll(".thumb")]
  const current = tabs.findIndex(tab => tab.matches('[aria-current="true"]'))
  const saved: Library | null = JSON.parse(window.localStorage.getItem("bubbles.studio.v4") ?? "null")
  const fields = [...document.querySelectorAll("textarea")]
  const lines = fields.map(field => ({
    id: Number(field.dataset.id),
    me: field.parentElement!.classList.contains("me"),
    text: field.value,
  }))
  const preview = !!document.querySelector('[aria-label="Playback position"]')
  const empty = lines.every(line => !line.text.trim())
  return {
    ready: !!document.querySelector(".sheet canvas"),
    selected: tabs.filter(tab => tab.matches('[aria-current="true"]')).length,
    current,
    preview,
    lines,
    saved: saved?.current ?? null,
    drafts: saved?.drafts.map(chat => JSON.stringify(chat)) ?? [],
    matches: !saved || preview || JSON.stringify(lines) === JSON.stringify(saved.drafts[current]?.lines),
    messages: JSON.stringify(saved?.drafts[current]?.lines ?? lines),
    controlsMatch: [".play", ".export"].every(selector => !!document.querySelector(selector + ":enabled") === !empty),
    reloaded: lastAction === "Reload",
    typing: document.activeElement?.matches("textarea, .stamp") ?? false,
    drag: !!lastAction && typeof lastAction === "object" && "MouseDrag" in lastAction,
    stuck: !!document.querySelector(".ghost, .drop-line, .dragging"),
  }
})

export const loaded = eventually(() => editor.current.ready).within(5, "seconds")
export const consistentEditor = always(() => {
  const s = editor.current
  return (
    !s.ready ||
    (s.selected === 1 &&
      !s.stuck &&
      s.matches &&
      (s.saved === null || s.saved === s.current) &&
      new Set(s.lines.map(l => l.id)).size === s.lines.length &&
      (s.preview ? s.lines.length === 0 : s.controlsMatch))
  )
})

export const draftsStaySeparate = always(() => {
  const before = editor.current
  if (!before.ready) return true
  return next(() => {
    const after = editor.current
    if (!after.ready) return true
    if (after.reloaded && before.current !== after.current) return false
    return before.drafts.every(
      (draft, i) => (!after.reloaded && i === before.current && i === after.current) || draft === after.drafts[i],
    )
  })
})

export const playbackPreservesMessages = always(() => {
  const before = editor.current
  if (!before.ready || before.saved === null) return true
  return next(() => {
    const after = editor.current
    return !after.preview || after.current !== before.current || before.messages === after.messages
  })
})

export const dragPreservesMessages = always(() => {
  const before = editor.current
  if (!before.ready || before.preview) return true
  const contents = (lines: typeof before.lines) =>
    JSON.stringify([...lines].sort((a, b) => a.id - b.id).map(({ id, text }) => [id, text]))
  return next(() => !editor.current.drag || contents(before.lines) === contents(editor.current.lines))
})

// Only aim at visible elements. Downloads and clipboard writes belong to Playwright.
function clicks(selector: string) {
  const targets = extract(({ document }) =>
    [...document.querySelectorAll(selector)].flatMap(element => {
      const rect = element.getBoundingClientRect()
      const x = rect.left + rect.width / 2,
        y = rect.top + rect.height / 2
      if (!element.contains(document.elementFromPoint(x, y))) return []
      return [{ Click: { point: { x, y }, fingerprint: getFingerprint(element) } }]
    }),
  )
  return actions(() => targets.current)
}

const viewport = extract(({ window }) => ({ width: window.innerWidth, height: window.innerHeight }))
const drags = clicks("textarea:not(:focus)").flatMap(action => {
  if (typeof action === "string" || !("Click" in action)) return []
  const { x, y } = action.Click.point
  if (typeof x !== "number" || typeof y !== "number") return []
  const { width, height } = viewport.current
  const offsets: [number, number][] = [
    [0, 90],
    [0, -90],
    [145, 0],
    [-145, 0],
  ]
  return offsets
    .map(([dx, dy]) => ({ x: x + dx, y: y + dy }))
    .filter(to => to.x >= 0 && to.x < width && to.y >= 0 && to.y < height)
    .map(to => ({ MouseDrag: { from: { x, y }, to, steps: 6, delayMillis: 10 } }))
})

export const waitForPage = actions(() => ["Wait"]).when(() => !editor.current.ready)
export const explore = weighted([
  [20, clicks("textarea, .stamp")],
  [
    24,
    actions(() => [
      { TypeText: { text: { Regexp: "[a-zA-Z ]{1,15}" } } },
      { PressKey: { code: 13 } },
      { PressKey: { code: 8 } },
      { PressKey: { code: 38, alt: true } },
      { PressKey: { code: 40, alt: true } },
    ]).when(() => editor.current.typing),
  ],
  [14, clicks("header button, .first, .inline-tools button, .example .tool")],
  [16, clicks(".controls button:enabled:not(.export), .controls input")],
  [12, clicks("nav button")],
  [12, drags],
  [3, scroll],
  [3, reload],
]).when(() => editor.current.ready)
