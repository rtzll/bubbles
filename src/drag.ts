import { Effect, Queue, Stream } from "effect"
import { Mount } from "effect/ui"
import { Msg } from "./state"

// An unfocused bubble can be picked up. Once editing, dragging selects text normally.
export const Drag = Mount.makeStream("BubbleDrag", {}, (sheet: HTMLDivElement) =>
  Stream.callback<typeof Msg.Type>(queue =>
    Effect.acquireRelease(
      Effect.sync(() => attach(sheet, message => Queue.offerUnsafe(queue, message))),
      detach => Effect.sync(detach),
    ),
  ),
)

function attach(sheet: HTMLElement, send: (msg: typeof Msg.Type) => void) {
  let cancel = () => {}
  function down(event: PointerEvent) {
    if (!event.isPrimary || event.button !== 0 || !(event.target instanceof HTMLTextAreaElement)) return
    const input = event.target
    const bubble = input.parentElement!
    if (input === document.activeElement) return
    cancel()
    const rows = [...sheet.querySelectorAll<HTMLElement>(".bubble")]
    const start = rows.indexOf(bubble)
    const rects = rows.map(r => r.getBoundingClientRect())
    const rect = rects[start]
    const first = rects[0]
    const last = rects.at(-1)
    if (!rect || !first || !last) return
    const bounds = sheet.getBoundingClientRect()
    const source = sheet.querySelector("canvas")!
    const scale = source.width / bounds.width
    const ghost = document.createElement("canvas")
    const mark = document.createElement("div")
    let target = start
    let flip = false
    const listeners = new AbortController()

    const move = (e: PointerEvent) => {
      if (e.pointerId !== event.pointerId) return
      const dx = e.clientX - event.clientX
      const dy = e.clientY - event.clientY
      if (!ghost.isConnected) {
        if (Math.hypot(dx, dy) < 6) return
        input.setPointerCapture(event.pointerId)
        input.blur()
        sheet.classList.add("dragging")
        bubble.classList.add("drag-origin")
        ghost.width = Math.round(rect.width * scale)
        ghost.height = Math.round(rect.height * scale)
        const painted = source.getBoundingClientRect()
        ghost
          .getContext("2d")!
          .drawImage(
            source,
            (rect.left - painted.left) * scale,
            (rect.top - painted.top) * scale,
            ghost.width,
            ghost.height,
            0,
            0,
            ghost.width,
            ghost.height,
          )
        ghost.className = "ghost"
        ghost.style.cssText = `width:${rect.width}px;height:${rect.height}px;left:${rect.left}px;top:${rect.top}px`
        ghost.style.borderRadius = getComputedStyle(input).borderRadius
        mark.className = "drop-line"
        document.body.append(mark, ghost)
      }
      // Keep wide bubbles visible even when the finger travels past the other side.
      const offset = Math.max(bounds.left - rect.left, Math.min(dx, bounds.right - rect.right))
      ghost.style.transform = `translate3d(${offset}px,${dy}px,0)`
      const center = rect.top + rect.height / 2 + dy
      target = rects.filter((r, i) => i !== start && r.top + r.height / 2 < center).length
      flip = target === start && (bubble.classList.contains("me") ? -dx : dx) > bounds.width * 0.24
      const gap = target > start ? target + 1 : target
      const above = rects[gap - 1]?.bottom ?? first.top - 12
      const below = rects[gap]?.top ?? last.bottom + 12
      mark.style.top = Math.round((above + below) / 2 - 1) + "px"
      mark.style.width = bounds.width - 32 + "px"
      mark.style.left = bounds.left + 16 + "px"
      mark.hidden = target === start
    }

    cancel = () => {
      cancel = () => {}
      listeners.abort()
      if (input.hasPointerCapture(event.pointerId)) input.releasePointerCapture(event.pointerId)
      ghost.remove()
      mark.remove()
      sheet.classList.remove("dragging")
      bubble.classList.remove("drag-origin")
    }
    const options = { signal: listeners.signal }
    window.addEventListener("pointermove", move, options)
    window.addEventListener(
      "pointercancel",
      e => {
        if (e.pointerId === event.pointerId) cancel()
      },
      options,
    )
    window.addEventListener(
      "keydown",
      e => {
        if (e.key === "Escape") cancel()
      },
      options,
    )
    window.addEventListener("blur", cancel, options)
    window.addEventListener(
      "pointerup",
      e => {
        if (e.pointerId !== event.pointerId) return
        cancel()
        if (target !== start || flip) send(Msg.Move({ id: Number(input.dataset.id), index: target, flip }))
      },
      options,
    )
  }
  const events = new AbortController()
  const options = { signal: events.signal }
  sheet.addEventListener("pointerdown", down, options)
  sheet.addEventListener(
    "mousedown",
    event => {
      if (event.target instanceof Element && event.target.closest(".inline-tools")) event.preventDefault()
    },
    options,
  )
  // After reordering a focused field some touch browsers leave :focus-within stale.
  function focus(e: FocusEvent) {
    if (e.target instanceof HTMLTextAreaElement) {
      e.target.parentElement?.toggleAttribute("data-editing", e.type === "focusin")
    }
  }
  sheet.addEventListener("focusin", focus, options)
  sheet.addEventListener("focusout", focus, options)
  return () => {
    cancel()
    events.abort()
  }
}
