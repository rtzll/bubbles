import { expect, test } from "bun:test"
import * as fc from "fast-check"
import { examples, initial, migrateLibrary } from "../src/chat"
import { wrap } from "../src/render"

const word = fc.array(fc.constantFrom("a", "界", "e\u0301", "🇩🇪", "👩🏽‍🚀", "👍🏽"), {
  minLength: 1, maxLength: 40,
})

test("long words wrap only at grapheme boundaries, even in narrow bubbles", () => {
  fc.assert(fc.property(word, fc.integer({ min: 1, max: 12 }), (letters, width) => {
    const rows = wrap(letters.join(""), s => s.length <= width)
    let offset = 0
    for (const row of rows) {
      let expected = letters[offset++]
      while (offset < letters.length && expected.length + letters[offset].length <= width) {
        expected += letters[offset++]
      }
      expect(row).toBe(expected)
    }
    expect(offset).toBe(letters.length)
  }))
})

test("trailing spaces never add a blank row to an exported paragraph", () => {
  fc.assert(fc.property(word, fc.integer({ min: 1, max: 20 }), (letters, width) => {
    const fits = (s: string) => s.length <= width
    const text = letters.join("")
    expect(wrap(text + " ", fits)).toEqual(wrap(text, fits))
  }))
})

const lines = fc.array(fc.record({
  me: fc.boolean(),
  text: fc.oneof(fc.constant(" \n "), fc.string({ maxLength: 120 }), word.map(w => w.join(""))),
}), { maxLength: 30 }).map(rows => rows.map((row, id) => ({ ...row, id })))

test("migration keeps every customized draft attached to its example and selects the right one", () => {
  fc.assert(fc.property(fc.boolean(), fc.integer({ min: 0, max: 5 }), lines, (v2, selected, rows) => {
    const drafts = examples.map(({ chat, name }) => ({ ...chat, stamp: name, lines: rows }))
    const [table, room, shortcut, ocean, bean, blank] = drafts
    const old = [bean, table, shortcut, room, ...(v2 ? [initial] : []), ocean, blank]
    const current = old.indexOf(drafts[selected])
    expect(migrateLibrary({ drafts: old, current })).toEqual({ drafts, current: selected })
  }))
})
