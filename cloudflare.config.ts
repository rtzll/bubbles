import { defineConfig } from "cf/config"

export default defineConfig({
  worker: {
    name: "bubbles",
    compatibilityDate: "2026-12-16",
    domains: ["bubbles.christianrotzoll.com"],
    workersDev: false,
    previewUrls: false,
  },
})
