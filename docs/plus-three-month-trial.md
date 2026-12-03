# Plus three-month trial frontend contract

New independent ward customers can register a card and receive three calendar months of Plus without an initial charge. The first charge requires separate consent during the final 30 days. Existing paid checkout remains the fallback for older servers and ineligible customers.

## API and display

- `/commercial/offer` optionally adds `trial: { enabled, months: 3, termsVersion }`. Absence leaves existing checkout intact. Card registration also requires the existing `ready` and seller-information checks.
- `GET /admin/commercial/v2/billing-scopes/{scope}/trial` returns eligibility, current price version, minimum staff, expected first charge date, monthly AI allowance and an optional trial. Initial staff comes from the server's minimum, not the larger Free allowance.
- `POST` to the same path starts a card-only registration with explicit trial consent, staff, price/terms versions and an idempotency key. SDK loading must succeed first; no paid order is created.
- The existing billing callback accepts an opaque `trialId`. Auth/customer/registration values are scrubbed before app initialization and held only in memory. A refresh can retrieve status; it cannot reconstruct missing authorization or charge a card.
- `POST /admin/commercial/v2/trials/{id}/confirm` completes card registration and starts the free entitlement. A successful response shows the actual end date and frozen monthly price.
- `POST /admin/commercial/v2/trials/{id}/conversion-consent` submits an unchecked, explicit consent with the server snapshot hash. `POST .../cancel` prevents paid conversion while retaining the original free end date.
- An expired or converted callback never claims a fresh free activation. No-consent expiry returns to ordinary paid signup with an explanation that no automatic charge was made.

## Validation

248 component, payment, callback, refresh and workspace regression tests passed. TypeScript, scoped ESLint and a Vite production build passed. Server integration tests and V99 are described in `gom-3/dutying-server-ai/docs/plus-three-month-trial-design.md`.

The frontend was built locally in the existing `dutying-web-ai` folder. Deployment and real TEST-PG card interactions were not performed. Deploy the compatible server and its migration before this frontend.

## Free monthly generation and chat access

Free receives one generation each calendar month. The entitlement remains authoritative for the balance and the new `policy.features.AI_CHAT_ADJUST` flag controls conversational adjustments independently. An absent flag preserves compatibility with older servers; explicit `false` disables adjustment entry, interpretation and execution in the UI. Initial generation, its condition confirmation and recovery remain available. Plus and its three-month trial retain chat access unless an administrator disables it. Plan descriptions and the usage screen show monthly allocation and the actual feature setting.

Frontend validation: 477 entitlement, plan, usage, generation, adjustment, authoring, semantic-review and error-presentation regression tests passed. TypeScript, scoped ESLint and a Vite production build passed. New tests cover administrator access changes, blocked cached adjustments and preserved standard generation and generation clarification. The server also enforces the feature and supplies monthly grants.
