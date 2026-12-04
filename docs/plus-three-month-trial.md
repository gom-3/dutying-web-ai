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

The original trial PR passed 248 component, payment, callback, refresh and workspace regression tests, TypeScript, scoped ESLint and a Vite production build. The current isolated integration tree passed 545 focused tests, all five TypeScript project checks, scoped ESLint and a product JS/CSS bundle with the React compiler. The dirty local editor also passed its 533 related tests. These are local/code checks; a real TEST-PG trial registration remains a separate deployment acceptance step. The current integration uses trial schema V100 after the separately applied initial-policy V99. Server integration tests and schema details are described in `gom-3/dutying-server-ai/docs/plus-three-month-trial-design.md`.

The frontend was built locally in the existing `dutying-web-ai` folder. Deployment and real TEST-PG card interactions were not performed. Deploy the compatible server and its migration before this frontend.

## AI editing entry and local review

Free monthly generation exhaustion and the independently advertised Free chat-adjustment restriction share a contextual Plus entry. The approved Korean headline is **이어서 근무표를 AI로 원하는 대로 조절해 보세요.** The eligible-owner action is **3개월 무료로 계속하기**. Trial availability is verified with the current ward scope, public capability and owner-only status; non-owners and ineligible or failed eligibility checks do not receive a free-trial promise. Ordinary access, traffic and cooldown errors retain their existing recovery messages.

Signup opens a focused dialog in the editor. Its primary message is card registration now, with no charge today. Exact staff capacity, monthly allowance, estimated free end date and the subsequent monthly price remain visible. Card registration is not paid-conversion consent; the existing separate final-30-day consent remains required. Existing trial owners retain management when new enrollment is disabled. A changed billing owner cannot approve conversion through stale UI.

Before the provider opens, the editor saves its current local draft synchronously and stops on save failure. The app dialog releases its focus and pointer locks before the Toss iframe opens. Canceling the provider restores signup. The return record contains only account, ward, scope, trial and an allowlisted `/make` selection path, expires after 24 hours, and is ignored for a different account, ward or trial. Provider authorization credentials remain memory-only. Returning does not automatically execute an AI request.

`freeMonthlyAiEnabled` is optional on the access context. Its absence preserves older servers. The explicit monthly gate can advertise the new Free/chat policy independently of unrelated quota switches. Code integration is separate from runtime activation and publishing the administrator-reviewed Free policy. Existing native Account clients require their separate rollout design; this web flow must not be described as a global native cost limit.

The server integration preserves applied V99 and renumbers the unshipped trial schema to the next available migration. The previously unshipped automatic Free-policy overwrite is excluded; reviewed policy publication and runtime activation remain separate steps.

Local visual review: `/tests/integration/plus-upgrade-preview.html` (optional `lang`, `role=editor`, `eligible=false`). All API/provider operations are intercepted in that fixture; it does not register a real card or charge money. The production router does not expose this fixture as an application route. Seven-language copies, KRW and Gregorian/KST formatting are shared with the current billing release.

## Free monthly generation and chat access

Free receives one generation each calendar month. The entitlement remains authoritative for the balance and the new `policy.features.AI_CHAT_ADJUST` flag controls conversational adjustments independently. An absent flag preserves compatibility with older servers; explicit `false` disables adjustment entry, interpretation and execution in the UI. Initial generation, its condition confirmation and recovery remain available. Plus and its three-month trial retain chat access unless an administrator disables it. Plan descriptions and the usage screen show monthly allocation and the actual feature setting.

Frontend validation: 477 entitlement, plan, usage, generation, adjustment, authoring, semantic-review and error-presentation regression tests passed. TypeScript, scoped ESLint and a Vite production build passed. New tests cover administrator access changes, blocked cached adjustments and preserved standard generation and generation clarification. The server also enforces the feature and supplies monthly grants.

## Temporary Korean-language billing rollout

New checkout, card-backed trial signup and new paid-conversion consent are available only when the selected web UI language is Korean. The server evaluates the same request language. Supported non-Korean languages retain the previous free individual generation and chat-adjustment flow without commercial quotas. Account region and IP are not eligibility criteria, so switching a Korean account to another language also enters this free flow. Technical limits and permissions remain in place.

Changing language does not cancel an accepted contract or previously consented conversion. Existing trial/subscription details, next payment, cancellation, refunds, receipts, card replacement and provider callbacks remain available in all supported languages. New frontend commercial cache entries are separated by language; stale Korean restrictions are hidden immediately after a language switch. Async AI work captures the policy when submitted. Legacy native clients and existing background renewal contracts remain unchanged. No database migration or runtime flag activation is introduced by the language gate.

The seven-language check covers the changed billing/trial flow, its errors and the international free notice. It does not declare all older hospital administration, inbox and workspace pages fully localized. Real TEST-PG acceptance and deployment remain separate.

Ward owners retain a translated subscription-management navigation link in non-Korean interfaces. It opens the current or only owned ward, or the billing chooser for multiple owned wards. The destination still hides new paid signup and trial enrollment in those languages; existing cancellation remains discoverable. The link is not an authorization grant, and server ownership checks remain authoritative.
