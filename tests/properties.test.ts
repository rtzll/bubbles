import { expect, test } from "bun:test"
import * as fc from "fast-check"
import { examples, initial, migrateLibrary, timeline } from "../src/chat"
import { frames } from "../src/export"
import { wrap } from "../src/render"
import { requiredAt } from "./requiredAt"

const seed = Number(process.env.PBT_SEED ?? 23)
// The stress run raises every case count.
const scale = Number(process.env.PBT_SCALE ?? 1)
fc.configureGlobal({ seed, numRuns: 100 * scale })

const word = fc.array(fc.constantFrom("a", "界", "e\u0301", "🇩🇪", "👩🏽‍🚀", "👍🏽"), {
  minLength: 1,
  maxLength: 40,
})

test("long words wrap only at grapheme boundaries, even in narrow bubbles", () => {
  void fc.assert(
    fc.property(word, fc.integer({ min: 1, max: 12 }), (letters, width) => {
      const rows = wrap(letters.join(""), s => s.length <= width)
      let offset = 0
      for (const row of rows) {
        let expected: string = requiredAt(letters, offset++)
        while (offset < letters.length) {
          const next = requiredAt(letters, offset)
          if (expected.length + next.length > width) break
          expected += next
          offset++
        }
        expect(row).toBe(expected)
      }
      expect(offset).toBe(letters.length)
    }),
  )
})

test("trailing spaces never add a blank row to an exported paragraph", () => {
  void fc.assert(
    fc.property(word, fc.integer({ min: 1, max: 20 }), (letters, width) => {
      const fits = (s: string) => s.length <= width
      const text = letters.join("")
      expect(wrap(text + " ", fits)).toEqual(wrap(text, fits))
    }),
  )
})

const lines = fc
  .array(
    fc.record({
      me: fc.boolean(),
      text: fc.oneof(
        fc.constant(" \n "),
        fc.string({ maxLength: 120 }),
        word.map(w => w.join("")),
      ),
    }),
    { maxLength: 30 },
  )
  .map(rows => rows.map((row, id) => ({ ...row, id })))

test("playback skips blanks, preserves order and keeps GIF frames within 5 ms of the timeline", () => {
  void fc.assert(
    fc.property(lines, fc.boolean(), fc.constantFrom(0.5, 1, 1.5, 2), (rows, typing, speed) => {
      const chat = { ...initial, lines: rows, typing, speed }
      const { events, duration } = timeline(chat)
      expect(events.map(({ id, me, text }) => ({ id, me, text }))).toEqual(rows.filter(line => line.text.trim()))
      const schedule = frames({ chat, boxes: events, duration })
      const times = new Set(schedule.map(frame => frame.at))
      for (const [i, event] of events.entries()) {
        expect(times.has(event.at)).toBe(true)
        if (i) {
          expect(event.at - requiredAt(events, i - 1).at).toBeGreaterThan(800)
          expect(times.has(event.at - 800)).toBe(typing && !event.me)
        }
      }
      let elapsed = 0
      for (const { at, delay } of schedule) {
        expect(Math.abs(elapsed - at / speed)).toBeLessThanOrEqual(5)
        expect(delay).toBeGreaterThan(0)
        expect(delay % 10).toBe(0)
        elapsed += delay
      }
      expect(elapsed).toBe(Math.round(duration / speed / 10) * 10)
    }),
    { numRuns: 250 * scale },
  )
})

test("migration keeps every customized draft attached to its example and selects the right one", () => {
  void fc.assert(
    fc.property(fc.boolean(), fc.integer({ min: 0, max: 5 }), lines, (v2, selected, rows) => {
      const drafts = examples.map(({ chat, name }) => ({ ...chat, stamp: name, lines: rows }))
      const [table, room, shortcut, ocean, bean, blank] = drafts
      if (!table || !room || !shortcut || !ocean || !bean || !blank) throw new Error("Expected all six drafts")
      const old = [bean, table, shortcut, room, ...(v2 ? [initial] : []), ocean, blank]
      const current = old.indexOf(requiredAt(drafts, selected))
      expect(migrateLibrary({ drafts: old, current })).toEqual({ drafts, current: selected })
    }),
  )
})
