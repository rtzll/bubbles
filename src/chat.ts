import { Schema } from "effect"

export const Line = Schema.Struct({
  id: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  me: Schema.Boolean,
  text: Schema.String,
})
export type Line = typeof Line.Type

export const Chat = Schema.Struct({
  lines: Schema.Array(Line),
  stamp: Schema.String,
  size: Schema.Finite.check(Schema.isGreaterThan(0)),
  dark: Schema.Boolean,
  green: Schema.Boolean,
  typing: Schema.Boolean,
  speed: Schema.Finite.check(Schema.isGreaterThan(0)),
})
export type Chat = typeof Chat.Type

const me = (text: string) => ({ me: true, text })
const them = (text: string) => ({ me: false, text })

function example(name: string, stamp: string, messages: Omit<Line, "id">[], dark = false, green = false) {
  const lines = messages.map((message, id) => ({ ...message, id }))
  const chat: Chat = { lines, stamp, size: 18, dark, green, typing: true, speed: 1 }
  return { name, chat }
}

export const examples = [
  example("Table for two", "Yesterday 5:32 PM", [
    me("Got us a table for two tonight"),
    them("Where? 🍷"),
    me("Facebook Marketplace"),
    me("Can you help me carry it?"),
  ]),
  example(
    "Room service",
    "Sunday 8:12 AM",
    [me("Breakfast in bed?"), them("Yes please"), them("Coffee too ☕️"), me("Great, I’ll have the same"), them("Wait")],
    true,
  ),
  example(
    "The shortcut",
    "Today 11:04 AM",
    [them("Did you take the shortcut?"), me("Yeah"), them("How much time did you save?"), me("I’m still on it")],
    false,
    true,
  ),
  example(
    "Ocean view",
    "Friday 4:18 PM",
    [
      them("How’s the new place?"),
      me("Ocean view 🌊"),
      them("Seriously?"),
      me("If I open Maps"),
      me("and zoom out a little"),
    ],
    true,
  ),
  example("Bean", "Today 9:41 AM", [
    me("I taught my dog how to text"),
    them("No you didn’t"),
    me("hi this is bean"),
    them("Prove it"),
    me("can you come over"),
    me("bring the yellow ball 🎾"),
  ]),
  example("Blank conversation", "", []),
] as const

export function exampleAt(index: number) {
  const entry = examples[index]
  if (!entry) throw new RangeError(`Missing example at index ${index}`)
  return entry
}

export const initial = examples[0].chat
export const sameChat = Schema.toEquivalence(Chat)
export const Library = Schema.Struct({ current: Schema.Int, drafts: Schema.Array(Chat) })

export type Library = typeof Library.Type
export const defaults: Library = { current: 0, drafts: examples.map(e => e.chat) }

// v2 had one extra example between Room service and Ocean view.
export function migrateLibrary(saved: Library): Library {
  const v2 = saved.drafts.length === 7
  const slots = v2 ? [1, 3, 2, 5, 0, 6] : [1, 3, 2, 4, 0, 5]
  let current = 0
  const drafts = slots.map((slot, index) => {
    const draft = saved.drafts[slot]
    if (!draft) throw new RangeError(`Missing saved draft at index ${slot}`)
    const original = exampleAt(index).chat
    // Refresh the theme of unedited templates, preserving custom conversations.
    const oldDark = slot === 1 || (slot === 3 && !v2)
    const migrated = sameChat(draft, { ...original, dark: oldDark }) ? original : draft
    if (slot === saved.current && !sameChat(migrated, original)) current = index
    return migrated
  })
  return { current, drafts }
}

export function timeline(chat: Chat, editing = false) {
  let at = 0
  const lines = editing ? chat.lines : chat.lines.filter(line => line.text.trim())
  const events = lines.map((line, i) => {
    const prev = lines[i - 1]
    if (prev) at += Math.min(2900, Math.max(1050, 680 + prev.text.length * 28)) + (prev.me !== line.me ? 500 : 0)
    return { ...line, at }
  })
  return { events, duration: at + 2400 }
}
