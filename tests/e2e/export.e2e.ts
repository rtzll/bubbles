import { readFile } from "node:fs/promises"
import { expect, test, type Page } from "@playwright/test"
import { PNG } from "pngjs"

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true })

async function download(page: Page, format: "png" | "gif") {
  await button(page, "Export").click()
  const pending = page.waitForEvent("download")
  await button(page, format === "png" ? "Download PNG" : "Animated GIF").click()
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

test("a too-tall GIF fails gracefully and the next export works", async ({ page }) => {
  const reply = page.getByLabel("Message 2")
  await reply.fill("Tall\n".repeat(110))
  await button(page, "Export").click()
  await button(page, "Animated GIF").click()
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
  await button(page, "Copy image").click()
  await expect(page.getByRole("status")).toContainText("Couldn’t copy")
  await expect(page.getByLabel("Message 2")).toHaveValue("World")
  expect(PNG.sync.read(await download(page, "png")).width).toBe(1170)
})
