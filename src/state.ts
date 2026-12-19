import { Schema, Struct } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Chat, Library } from "./chat"

export const Format = Schema.Literals(["png", "gif", "copy"])
export const State = Schema.Struct({
  library: Library,
  previous: Schema.NullOr(Chat),
  playing: Schema.Boolean,
  time: Schema.NullOr(Schema.Number),
  notice: Schema.String,
})
export type State = typeof State.Type

export const Msg = UiSchema.TaggedEnum({
  Change: { patch: Chat.mapFields(fields => Struct.map(Struct.omit(fields, ["lines"]), Schema.optionalKey)) },
  Choose: { index: Schema.Number },
  Swap: { id: Schema.Number },
  Write: { id: Schema.Number, text: Schema.String },
  Add: { index: Schema.Number, me: Schema.Boolean },
  Remove: { id: Schema.Number },
  Move: { id: Schema.Number, index: Schema.Number, flip: Schema.Boolean },
  Reset: {},
  Undo: {},
  Play: {},
  Stop: {},
  Tick: { delta: Schema.Number },
  Seek: { time: Schema.Number },
  Export: { kind: Format },
  Notice: { text: Schema.String },
  Dismiss: {},
})
export type H = Html.H<typeof Msg.Type>

export const field = (id: number) => Html.ref("line-" + id, "textarea")
export function current(s: State) { return s.library.drafts[s.library.current] }
