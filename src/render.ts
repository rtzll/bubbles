import { type Chat, timeline } from "./chat"

export const width = 390
const inset = 22
const family = 'system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif'
const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" })

export function wrap(text: string, fits: (s: string) => boolean) {
  const rows: string[] = []
  for (const paragraph of text.split("\n")) {
    let line = ""
    for (const word of paragraph.trimEnd().split(/(\s+)/)) {
      if (!word) continue
      if (line && !fits(line + word)) {
        rows.push(line.trimEnd())
        line = ""
        if (!word.trim()) continue
      }
      if (fits(word)) line += word
      else
        for (const { segment } of graphemes.segment(word)) {
          if (line && !fits(line + segment)) {
            rows.push(line)
            line = ""
          }
          line += segment
        }
    }
    rows.push(line.trimEnd())
  }
  return rows
}

// Measure on a detached canvas so page styles never affect wrapping.
export function layout(chat: Chat, editing = false) {
  const ctx = document.createElement("canvas").getContext("2d")!
  const { events, duration } = timeline(chat, editing)
  const font = `400 ${chat.size}px ${family}`
  const leading = Math.round(chat.size * 1.24)
  ctx.font = font
  let y = chat.stamp.trim() ? 49 : inset
  const boxes = events.map((event, index) => {
    const { text, me } = event
    const rows = wrap(text || "Message", s => ctx.measureText(s).width <= 270)
    const w = Math.ceil(Math.max(...rows.map(s => ctx.measureText(s).width))) + 24
    const h = rows.length * leading + 14
    const x = me ? width - inset - w : inset
    const box = { ...event, rows, x, y, w, h }
    y += h + (events[index + 1]?.me === me ? 3 : 10)
    return box
  })
  return { chat, font, leading, boxes, duration, height: Math.max(100, y - 10 + inset) }
}
export type Scene = ReturnType<typeof layout>

// Draw the tail in the same colour as the rounded body. Mirror it for outgoing texts.
function bubble(ctx: CanvasRenderingContext2D, w: number, h: number, tail: boolean, me: boolean) {
  ctx.beginPath()
  ctx.roundRect(0, 0, w, h, 18)
  ctx.fill()
  if (!tail) return
  ctx.save()
  ctx.translate(me ? w : 0, h)
  if (me) ctx.scale(-1, 1)
  ctx.beginPath()
  ctx.moveTo(0, -18)
  ctx.bezierCurveTo(0, -8, 0, -4, -7, 0)
  ctx.lineTo(18, 0)
  ctx.lineTo(12, -18)
  ctx.fill()
  ctx.restore()
}

export function draw(
  canvas: HTMLCanvasElement,
  scene: Scene,
  time: number,
  scale: number,
  motion = true,
  top = 0,
  height = scene.height,
) {
  const { chat, boxes, font, leading } = scene
  const w = Math.round(width * scale),
    h = Math.round(height * scale)
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w
    canvas.height = h
  }
  const ctx = canvas.getContext("2d")!
  ctx.setTransform(w / width, 0, 0, h / height, 0, (-top * h) / height)
  ctx.fillStyle = chat.dark ? "#000" : "#fff"
  ctx.fillRect(0, top, width, height)
  const received = chat.dark ? "#2d2d30" : "#e9e9eb"
  const sent = chat.green ? "#34c759" : "#087ffa"
  if (chat.stamp.trim()) {
    const stamp = chat.stamp.trim()
    const space = stamp.indexOf(" ")
    const day = space < 0 ? stamp : stamp.slice(0, space)
    const suffix = stamp.slice(day.length)
    ctx.fillStyle = chat.dark ? "#b4b4ba" : "#73737a"
    ctx.font = `400 12px ${family}`
    const suffixWidth = ctx.measureText(suffix).width
    ctx.font = `600 12px ${family}`
    const dayWidth = ctx.measureText(day).width
    const x = (width - dayWidth - suffixWidth) / 2
    ctx.fillText(day, x, 30)
    ctx.font = `400 12px ${family}`
    ctx.fillText(suffix, x + dayWidth, 30)
  }
  ctx.font = font
  for (const [i, box] of boxes.entries()) {
    const { x, y, w, h, rows, me, at } = box
    if (y > top + height) break
    if (y + h + 7 < top) continue
    if (at > time) {
      if (!me && chat.typing && at - time <= 800) {
        ctx.save()
        ctx.translate(x, y)
        ctx.fillStyle = received
        bubble(ctx, 59, 34, true, false)
        for (let j = 0; j < 3; j++) {
          const lift = motion ? Math.max(0, Math.sin((time - at + 800) / 105 - j)) : 0
          ctx.fillStyle = "#95959b"
          ctx.beginPath()
          ctx.arc(17 + 12 * j, 17 - 4 * lift, 4, 0, Math.PI * 2)
          ctx.fill()
        }
        ctx.restore()
      }
      break
    }
    const next = boxes[i + 1]
    const tail = !next || next.me !== me || next.at > time
    const remaining = motion && i > 0 ? Math.max(0, 1 - (time - at) / 220) ** 3 : 0
    ctx.save()
    ctx.translate(x, y + 7 * remaining)
    ctx.globalAlpha = 1 - remaining
    ctx.fillStyle = me ? sent : received
    bubble(ctx, w, h, tail, me)
    ctx.fillStyle = me || chat.dark ? "#fff" : "#090909"
    if (!box.text) ctx.globalAlpha = 0.65
    rows.forEach((row, i) => ctx.fillText(row, 12, 7 + (i + 0.5) * leading + chat.size * 0.34))
    ctx.restore()
  }
}
