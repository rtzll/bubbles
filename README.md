# Bubbles

**Make it up. Share it.**

Create imaginary conversations, edit every message and share them as screenshots or animated GIFs. Everything stays in your browser.

[![Creating “Table for two” from a blank chat, typing both sides, adding a timestamp and exporting a looping GIF](docs/demo.gif)](docs/demo.mp4)

[Try Bubbles](https://bubbles.christianrotzoll.com/) · [Watch the 19-second demo](docs/demo.mp4) · [See the exported GIF](docs/table-for-two.gif)

## Make a chat

1. **Start with a joke or a blank page.** Pick a thumbnail or choose **+**. Click a bubble to type. **Add message** switches speakers. **Enter** keeps the same speaker.
2. **Get the timing right.** Drag a bubble up or down to reorder it, or across the chat to change sides. Click the timestamp to edit it. Use **Aa**, the color dot and the moon to change text size, bubble color and appearance.
3. **Play it back.** Press **Play** to scrub through the conversation, adjust the speed or switch off the typing dots.
4. **Export.** Copy the image, download a PNG or save a looping GIF. Only the conversation appears in the export.

Each thumbnail keeps its own draft. The reset arrow restores the original example. **Undo** brings your edit back.

| Shortcut | Action |
| --- | --- |
| Enter / Shift + Enter | Add a message from the same speaker / insert a line break |
| ⌘ or Ctrl + / | Switch speaker |
| Option or Alt + ↑ / ↓ | Move the current message |
| Escape | Cancel a drag |
| ← / → | Browse examples when a thumbnail has focus |

## Privacy

Your messages stay in your browser. Bubbles renders every frame locally and uses no accounts, analytics or upload service. Drafts live in local storage. Clearing site data removes them. If storage is blocked, edits last only until reload.

## Run locally

From the directory containing this README, run these commands with [Bun](https://bun.sh/).

```sh
bun install --frozen-lockfile
bun run dev
```

Open the local URL printed by Vite. Copying an image requires localhost or HTTPS and clipboard permission. You can always download the PNG instead.

```sh
bun test
bun run build
bun run preview
```

The build type-checks the app and tests, then writes a static site to `dist/`.

## Deployment

[Cloudflare Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/) watches `main`. On every push, Cloudflare runs `bun test && bun run build:production`, then `bun run deploy` publishes only `dist/` to [bubbles.christianrotzoll.com](https://bubbles.christianrotzoll.com/).

For a fork, change the Worker name and domain in [cloudflare.config.ts](cloudflare.config.ts) and the production URL in [package.json](package.json). The URL gives the social preview images absolute links. Check the build with `bun run build:production` and `bun run deploy --dry-run`.

## How it works

[Effect UI](src/app.ts) handles editing, playback and export commands. A single [canvas renderer](src/render.ts) measures the bubbles, positions the editable fields and draws the output. The [GIF encoder](src/export.ts) loads on demand. A long pause uses one frame, so the file stays small while the reader catches up.

Bubbles works best with short conversations. Fonts and emoji follow the device. Very tall chats may need fewer messages or smaller text.

## License

[MIT](LICENSE) © 2026 Christian Rotzoll. See [third-party notices](public/THIRD_PARTY_NOTICES.txt) for the bundled font, icons and libraries.
