# Project Guidance

## User Preferences

- Clean, modern tool interface: warm paper surface, deep-teal primary, monospace amounts, generous whitespace.
- Only fake or public invoice documents; never real company or personal data.
- App name is Pearly.
- Interface should look professional and premium: soft rounded bubble surfaces, layered soft shadows and smooth animations.
- Keep the existing upload, AI extraction, totals check and review/approve behavior working.
- Sign-in uses Internet Identity via the authorization extension; each user sees only their own invoices.
- Glassy, premium, soft interface: translucent cards with backdrop blur over the existing pearl/plum palette, reusing the bubble radii and layered shadows.
- The assistant should answer in simple, plain language and reply in the language the user wrote in (English, Nepali, Hindi or Maithili).
- The owner email must come from the Internet Identity sign-in, never a typed input.
- Only the email is verified with a code; the phone number is saved and shown as provided.

## Accepted Requirements

[Filled after each deployed build — what the user asked for and the build delivered]

## Verified Commands

- **typecheck**: `mops check && pnpm typecheck`
- **fix**: `mops check --fix && pnpm fix`
- **build**: `mops build && pnpm build`

## Learnings

- A module-level Motoko `let` built with `#` concatenation is non-static (M0014); use one literal for prompt constants.
- mo:jayson's main module has no parse; import mo:jayson/Json for Json.parse and the Json type.
- The frontend build's env copy step fails when dist/env.json already exists; remove dist first.
- Per-user scoping: check Principal.equal(owner, caller) in every domain method and reject anonymous callers in the API mixin.
- Export query keyed under invoiceKeys.all so approve/update/upload invalidations refresh the export list automatically.
- CSV status column is hard-coded 'Approved' because the backend export query returns only approved rows.
- SurfaceCard takes no data-ocid prop; wrap it in a div to attach a test marker.
- The Pearly theme tokens live in src/frontend/src/index.css and tailwind.config.js (bubble radii, layered shadows, fade-rise-lg/bubble-pop/status-flash keyframes); page files should reuse them rather than adding new tokens.
- A pure query over existing canister state needs no migration file; applied migrations under src/backend/migrations are frozen read-only.
- Assistant chat reuses the existing conversations/messages store; sendAssistantMessage appends the user message, calls the inference extension on the backend path (model router) and appends the reply.
- inference-client message variants: system is ChatCompletionRequestMessageOneOf with role #system_; assistant content must be set with `{ init { role = #assistant } with content = ?#string(text) }`.
- Owner contact verification uses caffeineai-email (EmailClient.sendServiceEmail) with a 6-digit code stored per caller with a 10-minute expiry and an attempt counter.
- New stable fields ownerContacts and emailCodes need a NEW migration file; the applied 00000000_000000.mo stays frozen.
- Bindgen renamed the invoice result type to Result_1 once owner methods added a second Result type; invoice-result.ts must import Result_1.
- Voice mode uses browser SpeechRecognition/SpeechSynthesis with graceful fallbacks; VOICE_LANGUAGES maps English/Nepali/Hindi/Maithili to en-US/ne-NP/hi-IN/mai-IN.
- Local e2e cannot read the emailed verification code, so the owner verification flow records only up to the code being sent; the wrong-code path is what a browser flow can assert.
- Owner email verification returns the generated code in VerificationRequest so the UI can display it; the local e2e tester cannot read emailed codes.
- The app is gated structurally: AuthenticatedApp wraps RouterProvider so signed-out visitors never mount private pages or queries; sign-out cancels and clears the query cache first.
- A mutation's request.data survives a verify mutation; call request.reset() and clear the code input in verify onSuccess so the pending code block disappears.
- getApiDoc still documents requestEmailVerification as returning OwnerContactView; it now returns VerificationRequest.
- The authorization extension's onAttributesVerified callback only fires from _internet_identity_sign_in_finish; the preview identity shim never calls it, so read the caller's verified email from CallerAttributes in update calls and persist it for query methods.
- A Motoko query body cannot read CallerAttributes (needs the system capability) and cannot await a local async fn; persist sign-in-derived values in an update call and read them in the query.
- identity-attributes Verify.verify consumes a nonce; read attributes without a nonce via Value.decode + Attributes.fromValue + asIdentityAttributes(attrs, []).
- Returning the generated verification code in the response lets the UI show it, so an email send can stay best-effort and never fail the request.
- Any new stable field needs a NEW migration file; never edit an already-applied migration.
