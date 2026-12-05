# Feature development

## Where things go

| Change | File |
|---|---|
| A rule (who can do what, totals, status changes) | `src/backend/api.ts` |
| A new stored field | type in `store.ts`/`seed.ts`; if it should reach other phones, its collection must be in `SHARED_KEYS` |
| Something Munshi can do by voice | tool in `src/agent/agent.ts` (see [AGENTS.md](AGENTS.md)) |
| A Gemini text/vision task | new `task` branch in `api/gemini.ts` |
| A screen or card | `src/components/` (malik: `RepVoice`, `RepScreens`, `Console`; shopkeeper: `ShopApp`) |
| Any visible text | `src/strings.ts`, both `en` and `hi` |
| Colours, spacing | `src/styles.css` variables, `brand.config.ts` |

## Rules of the codebase

1. **UI never writes state directly for business actions.** It calls a function in `api.ts`, which checks the rule, updates state with `store.set`, and logs to the timeline.
2. **Every shared record has an `id` and gets `updatedAt`** (`stamp()`), or sync can't merge it.
3. **The model proposes, `api.ts` decides.** Prices, totals and commits are computed in code.
4. **No hardcoded people.** Names, companies and UPI IDs come from the logged-in users' profiles.
5. **Strings in two languages.** Add the key to both `en` and `hi`; other languages are translated on the fly.
6. **Phone first.** Check every screen at about 390 px wide; inputs use 16 px text so iOS doesn't zoom.

## Changing stored data

If a change breaks old saved data, bump `KEY` in `store.ts` (`munshi-state-vN`) and add the old key to the cleanup list. Also bump `CACHE` in `public/sw.js` on each release so phones fetch the new files.

## Workflow

1. Branch from `main`.
2. Make the change, run `npm run build` (type check + build).
3. Test the flow in two browsers (see [TESTING.md](TESTING.md)).
4. Before committing, check that no secret is in the diff:
   ```bash
   git diff | grep -inE "GEMINI_API_KEY=.+|ADMIN_PASSWORD=.+"
   ```
5. Commit with a short message that says what changed for the user.
