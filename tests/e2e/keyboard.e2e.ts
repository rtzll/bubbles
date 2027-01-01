import { expect, test, type Page } from "@playwright/test"

const message = (page: Page, n: number) => page.getByLabel("Message " + n, { exact: true })
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true })

test.beforeEach(async ({ page }) => {
  await page.goto("/")
  await expect(message(page, 1)).toBeVisible()
})

test("Enter during composition adds no message and reset restores the original text", async ({ page }) => {
  const first = message(page, 1)
  const original = await first.inputValue()
  await first.fill("Draft")
  await first.dispatchEvent("compositionstart")
  await first.dispatchEvent("keydown", { key: "Enter", isComposing: true })
  await expect(first).toBeFocused()
  await expect(page.locator("textarea")).toHaveCount(4)

  // Focus can leave the field without a compositionend event.
  await button(page, "Reset Table for two").press("Enter")
  await expect(first).toHaveValue(original)
})

test("deleting, undoing and resetting from the keyboard never drops focus", async ({ page }) => {
  await button(page, "Delete message").first().press("Enter")
  await expect(message(page, 1)).toBeFocused()
  await expect(message(page, 1)).toHaveValue("Where? 🍷")
  await button(page, "Undo").press("Enter")
  await expect(message(page, 1)).toBeFocused()
  await expect(message(page, 1)).toHaveValue("Got us a table for two tonight")

  await message(page, 2).press("Alt+ArrowUp")
  await button(page, "Undo").press("Enter")
  await expect(message(page, 2)).toBeFocused()
  await expect(message(page, 2)).toHaveValue("Where? 🍷")

  await message(page, 2).fill("")
  await message(page, 2).press("Backspace")
  await expect(message(page, 1)).toBeFocused()
  await page.keyboard.type("!")
  await expect(message(page, 1)).toHaveValue("Got us a table for two tonight!")

  await button(page, "Reset Table for two").press("Space")
  await expect(button(page, "Table for two")).toBeFocused()

  for (let i = 0; i < 4; i++) await button(page, "Delete message").first().press("Enter")
  await expect(button(page, "Write your first message")).toBeFocused()
})

test("adding a timestamp from the keyboard moves into it", async ({ page }) => {
  const stamp = page.getByLabel("Timestamp", { exact: true })
  await stamp.fill("")
  await button(page, "Add timestamp").press("Enter")
  await expect(stamp).toBeFocused()
  await expect(stamp).toHaveCSS("outline-style", "solid")
  await message(page, 1).focus()
  await expect(message(page, 1)).toHaveCSS("outline-style", "solid")
})

test("deleting with a pointer does not move focus into another message", async ({ page, isMobile }) => {
  test.skip(isMobile, "Touch screens show the message tools only while editing")
  await message(page, 1).hover()
  await button(page, "Delete message").first().click()
  await expect(message(page, 1)).toHaveValue("Where? 🍷")
  await expect(page.locator("textarea:focus")).toHaveCount(0)
})

test("focus returns to Play when the playback controls go away", async ({ page }) => {
  const play = button(page, "Play")
  await play.press("Enter")
  await button(page, "Stop playback").press("Enter")
  await expect(play).toBeFocused()
  await play.press("Enter")
  await button(page, "Pause").press("Enter")
  await page.getByRole("slider").press("End")
  await expect(play).toBeFocused()
  await play.press("Enter")
  await page.getByLabel("Playback speed").selectOption("2")
  await button(page, "Typing dots").focus()
  // The preview finishes on its own.
  await expect(play).toBeFocused({ timeout: 10_000 })
})

test("the export menu takes arrow keys, closes on Escape or Tab and keeps focus", async ({ page, isMobile }) => {
  test.skip(isMobile, "WebKit only tabs to buttons with a system setting")
  const trigger = button(page, "Export")
  const option = (name: string) => page.getByRole("menuitem", { name, exact: true })
  const menu = page.getByRole("menu")
  await trigger.press("Enter")
  await expect(option("Copy image")).toBeFocused()
  await page.keyboard.press("End")
  await expect(option("Animated GIF")).toBeFocused()
  await page.keyboard.press("Escape")
  await expect(menu).toBeHidden()
  await expect(trigger).toBeFocused()
  await trigger.press("Space")
  await expect(option("Copy image")).toBeFocused()
  await page.keyboard.press("Tab")
  await expect(menu).toBeHidden()
  await expect(button(page, "Previous example")).toBeFocused()

  const download = page.waitForEvent("download")
  await trigger.press("Enter")
  await expect(option("Copy image")).toBeFocused()
  await page.keyboard.press("ArrowDown")
  await page.keyboard.press("Enter")
  await download
  await expect(page.getByRole("status")).toHaveText("PNG downloaded")
  await expect(trigger).toBeFocused()
})

test("narrow playback tabs through the controls row before the playhead", async ({ page, isMobile }) => {
  test.skip(isMobile, "WebKit only tabs to buttons with a system setting")
  await page.setViewportSize({ width: 390, height: 844 })
  await button(page, "Play").press("Enter")
  await button(page, "Pause").press("Enter")
  const order = [
    page.getByLabel("Playback speed"),
    button(page, "Typing dots"),
    button(page, "Stop playback"),
    button(page, "Export"),
    page.getByRole("slider"),
  ]
  for (const control of order) {
    await page.keyboard.press("Tab")
    await expect(control).toBeFocused()
  }
  for (const control of order.slice(0, -1).reverse()) {
    await page.keyboard.press("Shift+Tab")
    await expect(control).toBeFocused()
  }
})
