#!/usr/bin/env node
/**
 * Black Friday back to Offers (29 Nov 2026, the shop's instruction):
 *
 *   - the hot-deals category is named Offers again, with the plain Offers
 *     description, and any Arabic typed for it in the shop app is set to
 *     العروض / the matching line
 *   - every homepage rail showing hot-deals is headed Offers / العروض
 *
 *   TARGET_BACKEND_URL=https://… ADMIN_EMAIL=… ADMIN_PASSWORD=… \
 *     node scripts/offers-catalogue.mjs [--apply]
 *
 * Dry run by default: prints what it would change. Run it on staging first.
 */
const APPLY = process.argv.includes("--apply")
const BACKEND = (process.env.TARGET_BACKEND_URL || "").replace(/\/$/, "")
const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env

if (!BACKEND || !ADMIN_EMAIL || !ADMIN_PASSWORD) {
  console.error("Set TARGET_BACKEND_URL, ADMIN_EMAIL and ADMIN_PASSWORD.")
  process.exit(1)
}

const NAME = "Offers"
const NAME_AR = "العروض"
const DESCRIPTION = "Every flower on offer, at its reduced price."
const DESCRIPTION_AR = "كل الورود المعروضة بسعرها المخفّض."

console.log(`${APPLY ? "APPLYING to" : "Dry run against"} ${BACKEND}\n`)

const login = await fetch(`${BACKEND}/auth/user/emailpass`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
})
if (!login.ok) {
  console.error(`Sign-in failed: ${login.status}`)
  process.exit(1)
}
const { token } = await login.json()

async function api(method, path, body) {
  const res = await fetch(`${BACKEND}${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${JSON.stringify(json).slice(0, 300)}`)
  return json
}
const step = async (label, fn) => {
  console.log(`${APPLY ? "•" : "would"} ${label}`)
  if (APPLY) await fn()
}

/* ------------------------------------------------------------ category */
const { product_categories: cats } = await api(
  "GET",
  "/admin/product-categories?limit=200&fields=id,name,handle,description,metadata"
)
const offers = cats.find((c) => c.handle === "hot-deals")
if (!offers) throw new Error("No hot-deals category on this backend.")
const meta = { ...(offers.metadata ?? {}) }
let metaChanged = false
if (meta.name_ar && meta.name_ar !== NAME_AR) (meta.name_ar = NAME_AR), (metaChanged = true)
if (meta.description_ar && meta.description_ar !== DESCRIPTION_AR)
  (meta.description_ar = DESCRIPTION_AR), (metaChanged = true)
if (offers.name !== NAME || offers.description !== DESCRIPTION || metaChanged) {
  await step(`rename "${offers.name}" (hot-deals) to "${NAME}"`, () =>
    api("POST", `/admin/product-categories/${offers.id}`, {
      name: NAME,
      description: DESCRIPTION,
      // An update replaces metadata, so the whole object goes back.
      ...(metaChanged ? { metadata: meta } : {}),
    })
  )
}

/* ------------------------------------------------------------ homepage */
const { sections = [] } = await api("GET", "/admin/homepage-sections").catch(() => ({}))
for (const s of sections.filter(
  (s) => s.resource_handle === "hot-deals" && (s.title !== NAME || s.title_ar !== NAME_AR)
)) {
  await step(`retitle homepage rail "${s.title}" to "${NAME}"`, () =>
    api("POST", `/admin/homepage-sections/${s.id}`, { title: NAME, title_ar: NAME_AR })
  )
}

console.log(APPLY ? "\nDone." : "\nNothing changed. Add --apply to make these changes.")
