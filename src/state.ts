import { Schema, Struct } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Chat, Library } from "./chat"

export const Format = Schema.Literals(["png", "gif", "copy"])
export const State = Schema.Struct({
  library: Library,
  previous: Schema.NullOr(Chat),
  // The message the last undoable move carried, so Undo can follow it.
  moved: Schema.NullOr(Schema.Number),
  playing: Schema.Boolean,
  time: Schema.NullOr(Schema.Number),
  notice: Schema.String,
  menu: Schema.Boolean,
})
export type State = typeof State.Type

export const Msg = UiSchema.TaggedEnum({
  Change: { patch: Chat.mapFields(fields => Struct.map(Struct.omit(fields, ["lines"]), Schema.optionalKey)) },
  Choose: { index: Schema.Number },
  Swap: { id: Schema.Number },
  Write: { id: Schema.Number, text: Schema.String },
  Add: { index: Schema.Number, me: Schema.Boolean },
  // `focus` is set for keyboard and assistive-tech activation, where the control that
  // had focus goes away. Pointer input leaves focus alone.
  Remove: { id: Schema.Number, focus: Schema.NullOr(Schema.Literals(["previous", "next"])) },
  Move: { id: Schema.Number, index: Schema.Number, flip: Schema.Boolean },
  Reset: { focus: Schema.Boolean },
  Undo: { focus: Schema.Boolean },
  Stamp: { focus: Schema.Boolean },
  Play: {},
  Stop: {},
  Tick: { delta: Schema.Number },
  Seek: { time: Schema.Number },
  OpenExport: {},
  CloseExport: {},
  Export: { kind: Format },
  Notice: { text: Schema.String },
  Dismiss: {},
})
export type H = Html.H<typeof Msg.Type>

export const field = (id: number) => Html.ref("line-" + id, "textarea")
export const stampField = Html.ref("stamp", "input")
export const firstMessage = Html.ref("first", "button")
export const thumbnail = (index: number) => Html.ref("example-" + index, "button")
export function current(s: State) {
  return s.library.drafts[s.library.current]
}
