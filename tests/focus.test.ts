import { expect, test } from "bun:test"
import { HtmlCommand } from "effect/ui/html"
import { Story } from "effect/ui/testing"
import { App } from "../src/app"
import { defaults } from "../src/chat"
import { field, firstMessage, Msg, stampField, thumbnail } from "../src/state"
import { requiredAt } from "./requiredAt"

const open = () => Story.start(App, defaults)
// Which element the last update asked to focus, settling that Command.
function focused(story: ReturnType<typeof open>) {
  const pending = story.pending[0] as { command: { args: { ref: { name: string } } } } | undefined
  if (!pending) return null
  story.resolve(HtmlCommand.Focus, { found: true })
  return pending.command.args.ref.name
}

test("deleting follows the keyboard and leaves pointer input alone", () => {
  const story = open()
  const [first, second, third] = requiredAt(story.model.library.drafts, 0).lines
  if (!first || !second || !third) throw new Error("Expected three messages for deletion")
  story.send(Msg.Remove({ id: second.id, focus: "next" }))
  expect(focused(story)).toBe(field(third.id).name)
  story.send(Msg.Remove({ id: third.id, focus: "previous" }))
  expect(focused(story)).toBe(field(first.id).name)
  story.send(Msg.Remove({ id: first.id, focus: null }))
  expect(focused(story)).toBeNull()
})

test("deleting the only message moves to the way back in", () => {
  const story = open()
  const lines = requiredAt(story.model.library.drafts, 0).lines
  for (const { id } of lines.slice(1)) story.send(Msg.Remove({ id, focus: null }))
  const remaining = requiredAt(story.model.library.drafts, 0).lines
  story.send(Msg.Remove({ id: requiredAt(remaining, 0).id, focus: "next" }))
  expect(focused(story)).toBe(firstMessage.name)
})

test("undo, reset and timestamp focus what they brought back", () => {
  const story = open()
  const { id } = requiredAt(requiredAt(story.model.library.drafts, 0).lines, 0)
  story.send(Msg.Remove({ id, focus: null })).send(Msg.Undo({ focus: true }))
  expect(focused(story)).toBe(field(id).name)
  story.send(Msg.Reset({ focus: true }))
  expect(focused(story)).toBe(thumbnail(0).name)
  story.send(Msg.Change({ patch: { stamp: "" } })).send(Msg.Stamp({ focus: true }))
  expect(focused(story)).toBe(stampField.name)
  expect(requiredAt(story.model.library.drafts, 0).stamp).toBe("Today")
})
