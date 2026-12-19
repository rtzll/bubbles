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

test("a narrow phone keeps a dragged bubble onscreen", async ({ page }) => {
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
})
