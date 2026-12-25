import { mkdirSync } from "node:fs"
import { createRequire } from "node:module"
import { join } from "node:path"
import { pathToFileURL } from "node:url"

const [base, ...rest] = process.argv.slice(2)
if (!base) {
  console.log("usage: node browser_check.mjs http://localhost:3000 / /pricing /contact")
  process.exit(2)
}
const paths = rest.length ? rest : ["/"]
const { chromium } = createRequire(pathToFileURL(join(process.cwd(), "package.json")))("playwright")
const shots = join(process.cwd(), ".loop", "shots")
const problems = new Set()
const links = new Map()
mkdirSync(shots, { recursive: true })
const browser = await chromium.launch()
for (const width of [375, 768, 1280, 1920]) {
  const page = await browser.newPage({ viewport: { width, height: 900 } })
  let at = ""
  page.on("console", m => m.type() === "error" && problems.add(`${at}: console error: ${m.text().slice(0, 200)}`))
  page.on("pageerror", e => problems.add(`${at}: page error: ${e.message.slice(0, 200)}`))
  page.on("response", r => r.status() >= 400 && problems.add(`${at}: ${r.status()} ${r.url()}`))
  for (at of paths) {
    await page.goto(new URL(at, base).href, { waitUntil: "load" })
    await page.waitForTimeout(500)
    const seen = await page.evaluate(() => ({
      wide: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      alt: [...document.images].filter(i => !i.hasAttribute("alt")).map(i => i.src),
      unnamed: [...document.querySelectorAll("input:not([type=hidden]):not([type=submit]):not([type=button]), select, textarea")]
        .filter(e => !e.labels?.length && !e.ariaLabel && !e.getAttribute("aria-labelledby") && !e.title).map(e => e.name || e.id || e.outerHTML.slice(0, 80)),
      links: [...document.links].map(a => a.href.split("#")[0]).filter(h => h.startsWith(location.origin)),
    }))
    if (seen.wide > 0) problems.add(`${at}: scrolls sideways by ${seen.wide}px at ${width}px`)
    seen.alt.forEach(s => problems.add(`${at}: image without alt: ${s}`))
    seen.unnamed.forEach(s => problems.add(`${at}: form field without a label: ${s}`))
    seen.links.forEach(l => links.has(l) || links.set(l, at))
    await page.screenshot({ path: join(shots, `${at.replace(/\W+/g, "-").replace(/^-|-$/g, "") || "home"}-${width}.png`), fullPage: true })
  }
  await page.close()
}
const request = (await browser.newContext()).request
for (const [link, from] of links) {
  const status = await request.get(link).then(r => r.status(), () => 0)
  if (status === 0 || status >= 400) problems.add(`${from}: broken link ${link} (${status || "no answer"})`)
}
await browser.close()
console.log([...problems].join("\n"))
console.log(`${paths.length} page(s) at 4 widths, ${links.size} link(s), ${problems.size} problem(s); screenshots in .loop/shots`)
process.exit(problems.size ? 1 : 0)
