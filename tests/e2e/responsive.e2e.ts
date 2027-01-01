import { expect, test } from "@playwright/test"

test("loading feedback is visible while the editor script is pending", async ({ page }) => {
  const script = Promise.withResolvers<void>()
  await page.route("**/assets/index-*.js", async route => {
    await script.promise
    await route.continue()
  })
  await page.goto("/", { waitUntil: "commit" })
  const loading = page.getByText("Opening Bubbles…")
  try {
    await expect(loading).toBeVisible()
  } finally {
    script.resolve()
  }
  await expect(page.getByLabel("Message 1")).toBeVisible()
  await expect(loading).toBeHidden()
})

test("landscape controls fit and the selected example stays visible after rotation", async ({ page }) => {
  await page.setViewportSize({ width: 568, height: 320 })
  await page.goto("/")
  await expect(page.getByRole("button", { name: "Export" })).toBeInViewport({ ratio: 1 })
  const blank = page.getByRole("button", { name: "Blank conversation" })
  await expect(blank).toBeInViewport({ ratio: 1 })
  await blank.click()
  await expect(blank).toHaveAttribute("aria-current", "true")
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(blank).toBeInViewport({ ratio: 1 })
  await expect(page.getByText("Write your first message")).toBeVisible()
})

test("a narrow phone has a full-width scrubber and keeps a dragged bubble onscreen", async ({ page, isMobile }) => {
  await page.setViewportSize({ width: 375, height: 667 })
  await page.goto("/")
  const first = page.getByLabel("Message 1")
  await expect(first).toBeVisible()
  const box = (await first.boundingBox())!
  const y = box.y + box.height / 2
  await page.mouse.move(box.x + box.width / 2, y)
  await page.mouse.down()
  await page.mouse.move(20, y, { steps: 5 })
  await expect(page.locator(".ghost")).toBeInViewport({ ratio: 1 })
  await page.mouse.up()
  await expect(page.locator(".them textarea").first()).toHaveValue("Got us a table for two tonight")
  await page.getByRole("button", { name: "Play", exact: true }).click()
  await page.getByRole("button", { name: "Pause" }).click()
  const slider = page.getByRole("slider")
  const track = (await slider.boundingBox())!
  expect(track.width).toBeGreaterThan(320)
  const position = { x: track.width / 2, y: track.height / 2 }
  if (isMobile) await slider.tap({ position })
  else await slider.click({ position })
  const progress = Number(await slider.inputValue()) / Number(await slider.getAttribute("max"))
  expect(progress).toBeCloseTo(0.5, 1)
})

test("long drafts keep a sharp canvas at both ends and a recognizable thumbnail", async ({ page }) => {
  await page.goto("/")
  await page.getByLabel("Message 1").fill("A long conversation")
  await page.evaluate(() => {
    const key = "bubbles.studio.v4"
    const library = JSON.parse(localStorage.getItem(key)!)
    library.drafts[0].lines = Array.from({ length: 500 }, (_, id) => ({ id, me: true, text: "Hello" }))
    localStorage.setItem(key, JSON.stringify(library))
  })
  await page.reload()
  const thumb = page.locator('.thumb[aria-current="true"] canvas')
  await expect.poll(() => thumb.evaluate(c => c.clientWidth / c.clientHeight)).toBeGreaterThan(0.5)
  for (const n of [1, 250, 500, 1]) {
    const field = page.getByLabel("Message " + n, { exact: true })
    await field.scrollIntoViewIfNeeded()
    await expect
      .poll(() =>
        field.evaluate(el => {
          const canvas = document.querySelector<HTMLCanvasElement>(".sheet canvas")!
          const image = canvas.getBoundingClientRect()
          const box = el.getBoundingClientRect()
          return canvas.width >= image.width && image.top <= box.top && image.bottom >= box.bottom
        }),
      )
      .toBe(true)
  }
})
