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

test("landscape controls and examples fit on a small phone", async ({ page }) => {
  await page.setViewportSize({ width: 568, height: 320 })
  await page.goto("/")
  await expect(page.getByRole("button", { name: "Export" })).toBeInViewport({ ratio: 1 })
  const blank = page.getByRole("button", { name: "Blank conversation" })
  await expect(blank).toBeInViewport({ ratio: 1 })
})
