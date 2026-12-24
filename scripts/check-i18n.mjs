// Every language is checked against English: no unknown keys, same placeholders. A missing
// string falls back to English, so it is reported without failing.
import { readdirSync, readFileSync } from "node:fs"

const root = new URL("../apps/web/locales/", import.meta.url)
const flat = (node, prefix = "") =>
  Object.entries(node).flatMap(([key, value]) =>
    typeof value === "string"
      ? [[prefix + key, value]]
      : flat(value, `${prefix}${key}.`)
  )
const read = (language) =>
  new Map(
    readdirSync(new URL(`${language}/`, root))
      .filter((file) => file.endsWith(".json"))
      .flatMap((file) =>
        flat(
          JSON.parse(readFileSync(new URL(`${language}/${file}`, root))),
          `${file.slice(0, -5)}:`
        )
      )
  )
const plural = /_(zero|one|two|few|many|other)$/
const marks = (text) =>
  [...new Set(text.match(/\{\{[^}]+\}\}|<\/?\w+\/?>/g))].sort().join(" ")

const english = read("en")
const forms = new Map(
  [...english].map(([key, text]) => [key.replace(plural, ""), marks(text)])
)
const problems = []
let missing = 0
for (const language of readdirSync(root).filter((name) => name !== "en")) {
  const translated = read(language)
  for (const [key, text] of translated) {
    const expected = forms.get(key.replace(plural, ""))
    if (expected === undefined) problems.push(`${language} ${key}: not in en`)
    // A plural form may leave the number out ("one file").
    else if (!plural.test(key) && marks(text) !== expected)
      problems.push(`${language} ${key}: has "${marks(text)}", en has "${expected}"`)
  }
  for (const key of english.keys())
    if (!plural.test(key) && !translated.has(key))
      missing++
}
if (problems.length) {
  console.error(problems.join("\n"))
  process.exit(1)
}
console.log(`translations are consistent; ${missing} strings fall back to English`)
