import { Effect } from "effect"
import { Command, Component, type Renderer } from "effect/ui"
import { Html, HtmlCommand, HtmlSubscription } from "effect/ui/html"
import { type Chat, type Line, exampleAt, Library, timeline } from "./chat"
import { Share } from "./export"
import { current, field, firstMessage, Msg, stampField, State, thumbnail } from "./state"
import { view } from "./view"

const dismiss = Command.make("Dismiss", { mode: "switch" }, () =>
  Effect.sleep("3 seconds").pipe(Effect.as(Msg.Dismiss())),
)

function edited(model: State, chat: Chat, undoable = false): State {
  const drafts = [...model.library.drafts]
  drafts[model.library.current] = chat
  return {
    ...model,
    library: { ...model.library, drafts },
    previous: undoable ? current(model) : null,
    moved: null,
    playing: false,
    time: null,
  }
}

const focus = <N extends HTMLElement>(ref: Renderer.Ref<N>) => HtmlCommand.focus(ref, () => Component.noop)

// The message Undo brings back, so the keyboard can follow it.
function restored(chat: Chat, previous: Chat) {
  const line = previous.lines.find(l => !chat.lines.some(c => c.id === l.id)) ?? previous.lines[0]
  return line ? focus(field(line.id)) : focus(firstMessage)
}

function updateLine(model: State, id: number, patch: Partial<Line>) {
  const chat = current(model)
  return edited(model, { ...chat, lines: chat.lines.map(l => (l.id === id ? { ...l, ...patch } : l)) })
}

export const App = Html.component({
  name: "Bubbles",
  props: Library,
  model: State,
  message: Msg,
}).make({
  init: ({ props }) => ({
    library: props,
    previous: null,
    moved: null,
    time: null,
    playing: false,
    notice: "",
    menu: false,
  }),
  subscriptions: ({ model }) => [model.playing && HtmlSubscription.onAnimationFrame(delta => Msg.Tick({ delta }))],
  update: {
    Change: ({ model }, { patch }) => ({
      ...edited(model, { ...current(model), ...patch }),
      time: model.time,
      playing: model.playing,
      moved: model.moved,
      // Undo the move, deletion or reset without discarding settings edited since.
      previous: model.previous && { ...model.previous, ...patch },
    }),
    Choose: ($, { index }) =>
      $.evolve({
        library: { ...$.model.library, current: index },
        previous: null,
        time: null,
        playing: false,
      }),
    Swap: ({ model }, { id }) => updateLine(model, id, { me: !current(model).lines.find(l => l.id === id)?.me }),
    Write: ({ model }, { id, text }) => updateLine(model, id, { text }),
    Add: ($, { index, me }) => {
      const chat = current($.model)
      const lines = [...chat.lines]
      const id = Math.max(-1, ...lines.map(l => l.id)) + 1
      lines.splice(index, 0, { id, me, text: "" })
      return $.set(edited($.model, { ...chat, lines })).run(focus(field(id)))
    },
    Remove: ($, { id, focus: toward }) => {
      const chat = current($.model)
      const index = chat.lines.findIndex(l => l.id === id)
      const lines = chat.lines.filter(l => l.id !== id)
      const next = edited($.model, { ...chat, lines }, true)
      if (!toward) return next
      const line = toward === "previous" ? (lines[index - 1] ?? lines[0]) : (lines[index] ?? lines[index - 1])
      return $.set(next).run(line ? focus(field(line.id)) : focus(firstMessage))
    },
    Move: ({ model }, { id, index, flip }) => {
      const chat = current(model)
      const lines = [...chat.lines]
      const from = lines.findIndex(l => l.id === id)
      const line = lines[from]
      if (!line || !lines[index]) return model
      lines.splice(from, 1)
      lines.splice(index, 0, flip ? { ...line, me: !line.me } : line)
      return { ...edited(model, { ...chat, lines }, true), moved: id }
    },
    Reset: ($, message) => {
      const index = $.model.library.current
      const next = edited($.model, exampleAt(index).chat, true)
      return message.focus ? $.set(next).run(focus(thumbnail(index))) : next
    },
    Undo: ($, message) => {
      const chat = current($.model)
      const previous = $.model.previous ?? chat
      const next = edited($.model, previous)
      if (!message.focus) return next
      return $.set(next).run($.model.moved === null ? restored(chat, previous) : focus(field($.model.moved)))
    },
    Stamp: ($, message) => {
      const next = edited($.model, { ...current($.model), stamp: "Today" })
      const state = {
        ...next,
        previous: $.model.previous && { ...$.model.previous, stamp: "Today" },
        time: $.model.time,
        playing: $.model.playing,
        moved: $.model.moved,
      }
      return message.focus && state.time === null ? $.set(state).run(focus(stampField)) : $.set(state)
    },
    Stop: $ => $.evolve({ time: null, playing: false }),
    Play: ({ model }) => ({ ...model, playing: !model.playing, time: model.time ?? 0 }),
    Tick: ({ model }, { delta }) => {
      if (!model.playing) return model
      const time = (model.time ?? 0) + Math.min(delta, 100) * current(model).speed
      return time >= timeline(current(model)).duration ? { ...model, playing: false, time: null } : { ...model, time }
    },
    Seek: ($, { time }) =>
      $.evolve({ time: time >= timeline(current($.model)).duration ? null : time, playing: false }),
    OpenExport: $ => $.evolve({ menu: true }),
    CloseExport: $ => $.evolve({ menu: false }),
    Export: ($, { kind }) =>
      $.evolve({ notice: "", playing: false, time: null, menu: false }).run(
        Share.make({ chat: current($.model), kind }).pipe(
          Command.match({
            onSuccess: text => Msg.Notice({ text }),
            onFailure: error => Msg.Notice({ text: error.reason }),
          }),
        ),
      ),
    Notice: ($, { text }) => $.evolve({ notice: text }).run(dismiss.make()),
    Dismiss: $ => $.evolve({ notice: "" }),
  },
  view,
})
