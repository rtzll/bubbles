import { readFile } from "node:fs/promises"
import { expect, test, type Page } from "@playwright/test"
import { decompressFrames, parseGIF } from "gifuct-js"
import { PNG } from "pngjs"
import { requiredAt } from "../requiredAt"

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true })
const option = (page: Page, name: string) => page.getByRole("menuitem", { name, exact: true })

async function download(page: Page, format: "png" | "gif") {
  await button(page, "Export").click()
  const pending = page.waitForEvent("download")
  await option(page, format === "png" ? "Download PNG" : "Animated GIF").click()
  const file = await pending
  expect(file.suggestedFilename()).toBe("bubbles." + format)
  return readFile(await file.path())
}

test.beforeEach(async ({ page }) => {
  await page.goto("/")
  await button(page, "Previous example").click()
  await button(page, "Write your first message").click()
  await expect(button(page, "Export")).toBeDisabled()
  await page.getByLabel("Message 1").fill("Hello")
  await button(page, "Add message").click()
  await page.getByLabel("Message 2").fill("World")
})

test("PNG contains both speakers, text and no extra row for an empty field", async ({ page }) => {
  await button(page, "Add message").click()
  const { width, height, data } = PNG.sync.read(await download(page, "png"))
  expect([width, height]).toEqual([1170, 378])
  const pixel = (x: number, y: number) => [...data.subarray((y * width + x) * 4, (y * width + x) * 4 + 3)]
  expect(pixel(1080, 120)).toEqual([8, 127, 250])
  expect(pixel(90, 258)).toEqual([233, 233, 235])
  expect(pixel(585, 189)).toEqual([255, 255, 255])
  expect(data.some((value, i) => i % 4 === 0 && value < 60 && i > 200 * width * 4)).toBe(true)
})

test("looping GIF reveals the reply and respects double speed to the nearest centisecond", async ({ page }) => {
  await button(page, "Play").click()
  await button(page, "Pause").click()
  await page.getByLabel("Playback speed").selectOption("2")
  await button(page, "Typing dots").click()
  const bytes = await download(page, "gif")
  const gif = parseGIF(Uint8Array.from(bytes).buffer)
  expect([gif.lsd.width, gif.lsd.height]).toEqual([780, 252])
  expect(gif.frames).toContainEqual(
    expect.objectContaining({
      application: expect.objectContaining({ id: "NETSCAPE2.0", blocks: new Uint8Array([1, 0, 0]) }),
    }),
  )
  const frames = decompressFrames(gif, true)
  expect(frames).toHaveLength(6)
  const reply = (index: number) => requiredAt(requiredAt(frames, index).patch, (172 * 780 + 60) * 4)
  expect(reply(0)).toBe(255)
  expect(reply(5)).toBeLessThan(245)
  // Two short messages on opposite sides, then a 2400ms hold.
  expect(frames.reduce((sum, frame) => sum + frame.delay, 0)).toBe(1980)
})

test("a too-tall GIF fails gracefully and the next export works", async ({ page }) => {
  const reply = page.getByLabel("Message 2")
  await reply.fill("Tall\n".repeat(110))
  await button(page, "Export").click()
  await option(page, "Animated GIF").click()
  await expect(page.getByRole("status")).toContainText("too tall")
  await reply.fill("Short")
  expect(PNG.sync.read(await download(page, "png")).height).toBe(378)
})

test("denied clipboard access leaves the conversation available for download", async ({ page }) => {
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { write: () => Promise.reject(new DOMException("Denied", "NotAllowedError")) },
    })
  })
  await button(page, "Export").click()
  await option(page, "Copy image").click()
  await expect(page.getByRole("status")).toContainText("Couldn’t copy")
  await expect(page.getByLabel("Message 2")).toHaveValue("World")
  expect(PNG.sync.read(await download(page, "png")).width).toBe(1170)
})

test("Copy image writes to the clipboard during the click", async ({ page }) => {
  await page.evaluate(() => {
    let click: MouseEvent | undefined
    window.addEventListener(
      "click",
      event => {
        click = event
      },
      { capture: true },
    )
    Object.defineProperty(navigator, "clipboard", {
      value: {
        write: async () => {
          document.body.dataset.during = click?.currentTarget ? "click" : "later"
        },
      },
    })
  })
  await button(page, "Export").click()
  await option(page, "Copy image").click()
  await expect(page.locator("body")).toHaveAttribute("data-during", "click")
})
