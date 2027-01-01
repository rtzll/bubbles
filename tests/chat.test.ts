import { expect, test } from "bun:test"
import { initial, examples, migrateLibrary, sameChat, timeline } from "../src/chat"
import { wrap } from "../src/render"
import { frames } from "../src/export"

test("the carousel starts with the wine joke in light mode and alternates themes", () => {
  expect(examples.map(e => e.name)).toEqual([
    "Table for two",
    "Room service",
    "The shortcut",
    "Ocean view",
    "Bean",
    "Blank conversation",
  ])
  expect(examples.slice(0, -1).map(e => e.chat.dark)).toEqual([false, true, false, true, false])
})

test("existing libraries open on the light table joke and retain each edited draft", () => {
  const [table, room, shortcut, ocean, bean, blank] = examples.map(e => e.chat)
  const drafts = [bean, { ...table, dark: true }, shortcut, room, { ...ocean, dark: false }, blank]
  const defaults = migrateLibrary({ current: 0, drafts })
  expect(defaults.current).toBe(0)
  expect(defaults.drafts).toEqual(examples.map(e => e.chat))
  drafts[0] = { ...bean, stamp: "Custom" }
  drafts[5] = { ...blank, lines: initial.lines }
  const edited = migrateLibrary({ current: 0, drafts })
  expect(edited.current).toBe(4)
  expect(edited.drafts[4].stamp).toBe("Custom")
  expect(edited.drafts[5].lines).toEqual(initial.lines)
  drafts.splice(4, 0, initial)
  drafts[3] = { ...room, dark: false }
  expect(migrateLibrary({ current: 4, drafts })).toEqual({ current: 0, drafts: edited.drafts })
})

test("saved copies of templates only offer reset after an edit", () => {
  for (const { chat } of examples) {
    expect(sameChat(chat, JSON.parse(JSON.stringify(chat)))).toBe(true)
    expect(sameChat(chat, { ...chat, dark: !chat.dark })).toBe(false)
  }
  expect(sameChat(initial, { ...initial, lines: [] })).toBe(false)
})

test("the blank template starts with no messages or timestamp", () => {
  const blank = examples.at(-1)!.chat
  expect(blank.lines).toEqual([])
  expect(blank.stamp).toBe("")
})

test("wrapping preserves explicit breaks and never splits an emoji", () => {
  expect(wrap("abc de\n\nhi", s => s.length <= 4)).toEqual(["abc", "de", "", "hi"])
  expect(wrap("👍🏽👍🏽", s => s.length <= 3)).toEqual(["👍🏽", "👍🏽"])
  expect(wrap("abcdef", s => s.length <= 3)).toEqual(["abc", "def"])
})

test("typing starts after the previous message, even for short replies", () => {
  const lines = ["A", "B", " "].map((text, id) => ({ id, me: false, text }))
  const { events, duration } = timeline({ ...initial, lines })
  expect(events).toHaveLength(2)
  expect(events[0].at).toBe(0)
  expect(events[1].at - 800).toBeGreaterThan(0)
  expect(duration - events[1].at).toBeGreaterThan(2000)
})

test("GIF holds pauses and omits typing frames when disabled", () => {
  const { events: boxes, duration } = timeline(initial)
  const times = frames({ chat: initial, boxes, duration }).map(frame => frame.at)
  expect(times[0]).toBe(0)
  expect(times).toContain(boxes[1].at - 800)
  expect(times.every((t, i) => !i || t > times[i - 1])).toBe(true)
  expect(frames({ chat: { ...initial, typing: false }, boxes, duration })[1].at).toBe(boxes[1].at)
})

test("empty fields can be edited but do not appear in playback or exports", () => {
  const chat = { ...initial, lines: [{ id: 1, me: true, text: "" }] }
  expect(timeline(chat, true).events).toHaveLength(1)
  expect(timeline(chat).events).toHaveLength(0)
})
