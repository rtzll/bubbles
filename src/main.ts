import "@fontsource-variable/inter"
import "./style.css"
import { Effect, Fiber, Layer } from "effect"
import { BrowserHost } from "effect/ui/html"
import { App } from "./app"
import { browserStorage, loadLibrary } from "./drafts"
import { Share } from "./export"

// Only pointer interactions get motion. Keyboard navigation stays immediate.
const inputMode = Layer.effectDiscard(
  Effect.acquireRelease(
    Effect.sync(() => {
      const controller = new AbortController()
      const { signal } = controller
      const root = document.documentElement
      const pointer = () => root.toggleAttribute("data-pointer", true)
      function keyboard() {
        root.removeAttribute("data-pointer")
        document.addEventListener("pointermove", pointer, { once: true, signal })
      }
      keyboard()
      document.addEventListener("pointerdown", pointer, { capture: true, signal })
      document.addEventListener("keydown", keyboard, { capture: true, signal })
      return () => {
        controller.abort()
        root.removeAttribute("data-pointer")
      }
    }),
    cleanup => Effect.sync(cleanup),
  ),
)

const app = BrowserHost.mount(App, loadLibrary, document.getElementById("app")!, { head: false }).pipe(
  Layer.provide([browserStorage, Share.layer, inputMode]),
)
const fiber = Effect.runFork(Layer.launch(app))
if (import.meta.hot) {
  // Vite awaits the disposer before reloading, though its declaration says void.
  const hot: { dispose(cleanup: () => Promise<void>): void } = import.meta.hot
  hot.dispose(() => Effect.runPromise(Fiber.interrupt(fiber)))
}
