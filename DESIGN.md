# Design Brief

## Direction

Pearly — a luminous business workspace with royal-blue glass surfaces, plump rounded "bubble" geometry, and a serif wordmark that feels like considered stationery rather than a spreadsheet.

## Tone

Refined product minimalism — plush rounded surfaces and airy whitespace over soft ice-blue Day Glass, with sapphire actions and a luminous cyan accent. Moon Mode shifts to deep obsidian-navy.

## Differentiation

Plump bubble geometry (1.75rem radii on cards, buttons, inputs, pills) + soft layered blue-tinted shadows + a Fraunces serif wordmark and tabular Geist Mono amounts create a tactile, premium reading surface no default shadcn app has.

## Brand

- Wordmark: `Pearly` in Fraunces, `font-display font-semibold tracking-tight text-xl`; the dot of a small pearl glyph sits before it (a `size-2 rounded-full bg-primary` dot) — header left, `text-foreground`.
- Theme control: one-click `Moon Mode` / `Day Glass` toggle in the header; the theme preference stays in memory and is not written outside the encrypted vault.
- Document title: `Pearly — Invoice reader` (index.html `<title>` and og:title).
- Tagline: `Reads your invoices and checks the numbers.` (sign-in panel, muted).

## Color Palette

| Token      | OKLCH          | Role                                           |
| ---------- | -------------- | ---------------------------------------------- |
| background | 0.97 0.018 250 | soft ice-blue canvas                           |
| foreground | 0.22 0.055 258 | ink text (AA+ on background)                   |
| card       | 1 0 0          | white bubble surfaces: header, upload, list    |
| primary    | 0.48 0.19 262  | royal sapphire: primary actions and active states |
| primary-fg | 0.99 0.005 250 | text on sapphire                               |
| accent     | 0.91 0.065 245 | pale blue: hover rows and drop-zone tint       |
| muted      | 0.94 0.025 245 | secondary fills, table header, hover rows      |
| success    | 0.52 0.11 160  | Approved badge, totals-pass banner             |
| warning    | 0.79 0.13 72   | Needs review badge, totals-fail banner         |
| border     | 0.87 0.035 250 | blue hairline dividers                         |

Moon Mode uses `#060B19` with luminous cyan `#38BDF8` and electric blue `#3B82F6` glass accents; Day Glass uses `#EFF6FF` and sapphire `#1D4ED8`.

## Radius Scale (bubble)

- `--radius: 1rem` → `rounded-lg` (base controls). `rounded-bubble` = 1.75rem (cards, upload zone, summary). `rounded-bubble-lg` = 2.25rem (sign-in panel, hero blocks). `rounded-full` (pills, badges, icon buttons).

## Elevation & Depth

Ice-blue or obsidian-navy canvas with slow, blurred blue/cyan ambient orbs; translucent bubbles use a 24px glass blur, 165% saturation, a luminous hairline border and `shadow-bubble` (layered, blue-tinted). Interactive surfaces lift to `shadow-lift` on hover; sign-in panel and review summary use `shadow-glow`. No hard drops.

## Gradients & Glow

- `--gradient-primary` sapphire→electric blue `bg-primary-gradient` on primary buttons.
- `--gradient-pearl` white→ice blue `bg-pearl` on the sign-in panel.
- `.glow-soft` ambient blue halo behind the auth panel; `.bg-pearl-sheen` faint diagonal highlight on card tops.

## Typography

- Display: Fraunces — wordmark, page titles ("Invoices", "Review invoice"), section headings.
- Body: Satoshi — labels, buttons, table text, field values.
- Mono: Geist Mono — all monetary amounts, dates (`.amount` utility, tabular-nums).
- Scale: wordmark `text-xl font-semibold tracking-tight`, page title `text-3xl font-semibold tracking-tight`, section heading `text-lg font-semibold`, label `text-xs font-medium uppercase tracking-wider text-muted-foreground`, body `text-sm`, amount `amount text-sm`.

## Structural Zones

| Zone        | Background          | Border   | Notes                                         |
| ----------- | ------------------- | -------- | --------------------------------------------- |
| Header      | bg-card/80 backdrop-blur | border-b | pearl dot + Pearly wordmark left; principal + Sign out right |
| Content     | bg-background       | —        | centered `max-w-5xl mx-auto` column           |
| Upload zone | bg-card             | —        | `rounded-bubble` card, dashed `dropzone`, `shadow-bubble` |
| List        | bg-card             | —        | `rounded-bubble` card, rows divided by border |
| Review      | bg-background       | —        | two-column: fields left, sticky summary right |

## Spacing & Rhythm

Content `px-4 sm:px-6 lg:px-8 py-8 lg:py-12`, card gaps `space-y-6`, table rows `px-5 py-4`, review grid `gap-6 lg:grid-cols-[1fr_340px]`.

## Component Patterns

- Buttons: `rounded-full` pills; primary = `bg-primary-gradient text-primary-foreground shadow-subtle hover:shadow-lift press`; secondary = `rounded-full border bg-card hover:bg-muted`; focus `ring-2 ring-ring ring-offset-2`.
- Export CSV: secondary pill button with `Download` lucide icon, `rounded-full border bg-card text-foreground hover:bg-muted`, sits top-right of the invoice list card header, aligned with the "Invoices" heading row.
- Cards: `rounded-bubble bg-card border shadow-bubble`; sign-in panel `rounded-bubble-lg shadow-glow p-8 bg-pearl`.
- Badges: pill `rounded-full px-2.5 py-0.5 text-xs font-medium`; Needs review `bg-warning/15 text-warning-foreground border-warning/30`, Ready `bg-accent text-accent-foreground`, Approved `bg-success/15 text-success border-success/30`; status change plays `animate-status-flash`.
- Payment badges use the same pill system: Draft `bg-accent text-accent-foreground`, Unpaid `bg-warning/15 text-warning-foreground`, Paid `bg-success/15 text-success`; currency selectors use the existing rounded-xl control style.
- Invoice amounts remain integer minor units and display the selected currency symbol: NPR `Rs.`, INR `₹`, USD `$`. Changing currency changes the displayed unit only; it does not convert values.
- Banners: `rounded-2xl border px-4 py-3`; fail `border-warning/40 bg-warning/10`, pass `border-success/40 bg-success/10`.
- Fields: `Input`/`Label` shadcn with `rounded-xl`; amounts use `.amount`.

## Motion

- Entrance: page blocks `animate-fade-rise-lg` 0.5s `cubic-bezier(0.22,1,0.36,1)`; cards/list items `animate-bubble-pop` 0.4s, staggered with inline `animationDelay` 40–60ms per index.
- Hover: bubbles `.lift` (translateY -2px + `shadow-lift`) 0.32s; rows `bg-muted` via `transition-smooth`.
- Press: `.press` scale 0.97.
- Status change: `animate-status-flash` 0.32s on badge swap.
- Decorative: "Reading invoice…" row `.shimmer` sweep.
- Reduced motion: global `prefers-reduced-motion` rule zeroes transitions/animations and disables `.lift` translate.
- Route entrance and open dialogs use a 280ms slide/fade ease; invoice-list items and summary cards stagger their entrance.

## Accessibility

- Contrast: keep body text ≥ 4.5:1 in both themes and verify primary action labels against sapphire glass.
- Focus: every interactive element `focus-visible:ring-2 ring-ring ring-offset-2 ring-offset-background`.
- Preserve all `data-ocid`/test selectors and visible labels: "Upload invoice PDF", "No invoices yet", "Approved", "Needs review", "Ready", "Sign in", "Choose PDF", "Approve invoice", "Save corrections", "Export CSV".

## Constraints

- Tokens only — no hex/arbitrary colors in components.
- Sapphire blue for primary actions and active states; cyan is reserved for Moon Mode glass highlights and voice feedback.
- Amounts always monospace tabular (`.amount`); never proportional font.
- Responsive: list collapses to stacked cards under `md`; review grid stacks under `lg`.

## Signature Detail

Fraunces serif "Pearly" wordmark with a sapphire pearl dot, paired with plump 1.75rem bubble cards and Geist Mono tabular amounts aligned like a real ledger — the tactile premium ledger.

## Glass Surfaces (Assistant + My details)

- `.glass` — translucent card: white 0.68 fill + `backdrop-blur(24px) saturate(165%)` + luminous blue hairline + inner top highlight. Use for conversation list, message thread shell, contact form card and ledger cards.
- `.glass-strong` — denser blue-tinted fill + blur(24px) for the composer bar and sticky status panels.
- `.glass-rim` — inner pearl rim only (top highlight + faint bottom shade) for inputs and small chips.
- `.glass-sheen` — faint diagonal highlight overlay on card tops (pearl polish).
- `.bubble-user` / `.bubble-assistant` — chat bubbles: user = sapphire gradient with tail bottom-right; assistant = translucent glass with tail bottom-left.
- `.listening-pulse` — blue ring pulse while voice is listening; the voice orb animates liquid cyan-blue while live.
- All degrade gracefully: solid `bg-card` fallback when backdrop-blur unsupported.

## Assistant Screen (`/assistant`, nav "Assistant")

- Layout: `max-w-5xl` two-pane on `lg` — left conversation rail `w-72` (`glass`), right thread column flex-1. Stacks: rail becomes a horizontal scroll strip of chat chips under `lg`.
- Title block: `Assistant` (`text-3xl font-semibold tracking-tight font-display`) + subtitle `Ask anything about your business.` (`text-sm text-muted-foreground`).
- Rail: header row `Chats` + `New chat` pill button (primary-gradient, `Plus` icon). Each row: title `text-sm font-medium truncate` over last-updated `text-xs text-muted-foreground` (relative time). Active row `bg-accent/60 rounded-2xl`. Rows `.lift`.
- Thread: user bubble right-aligned `bubble-user px-4 py-3 max-w-[85%]`; assistant bubble left `bubble-assistant px-4 py-3 max-w-[85%]` with a `Read aloud` control row beneath. Bubbles `animate-bubble-pop`.
- Pending: assistant bubble shows three `typing-bounce` dots + label `Thinking…` (`text-sm text-muted-foreground`).
- Error: assistant bubble `border-destructive/40 bg-destructive/5` with message + `Try again` secondary pill.
- Composer (sticky bottom, `glass-strong rounded-bubble p-3`): textarea placeholder `Ask a business question`, `Send` primary pill (paper-plane icon), voice row below (see Voice).
- Empty state (new chat): centered in thread — pearl dot glyph, `Ask your first question to get started.` (`text-base text-muted-foreground`), 3 suggestion chips (`rounded-full border bg-card/70`) e.g. `Summarize this month`, `Draft a payment reminder`, `What is my biggest expense?`.
- Signed-out: reuse the branded sign-in panel (`bg-pearl rounded-bubble-lg shadow-glow p-8`, tagline `Reads your invoices and checks the numbers.`, `Sign in` button); the assistant route renders only this panel.
- If local Ollama is unavailable and no cloud key is configured, answer from decrypted invoice summaries in the local English, Hindi, Nepali or Maithili vault agent. No setup or remote transfer is required.

## Invoices Cashflow and Khata

- Four glass overview cards show Total Volume, Collected (Paid), Pending (Unpaid) and Needs Review for the last 24 hours. Aggregate money with `bigint` and keep NPR, INR and USD totals separate; never add unlike currencies.
- The invoice history date picker and active-date pills open older invoice days; the selected date scopes both Khata balances and Assistant context.
- The `Parties / Khata` page groups invoices by their saved vendor/client name, shows invoice count, collected amounts and outstanding Udharo by currency, and opens the native share sheet for a party statement.
- CSV exports use the native file share sheet when supported and otherwise keep the existing browser download.

## Voice Controls (inside composer)

- Language selector: `Label` `Voice language` (`text-xs uppercase tracking-wider text-muted-foreground`) + shadcn `Select` (`rounded-xl glass-rim`) options: `English`, `Nepali`, `Hindi`, `Maithili`, `Malayalam`.
- `Speak` button: secondary pill with `Mic` icon; while active becomes `Listening…` with `listening-pulse` + `Square`/`Stop` affordance; label toggles `Speak` → `Listening…` → `Stop`.
- `Read aloud` on each assistant bubble: ghost text button `text-xs text-muted-foreground hover:text-foreground` with `Volume2` icon; while speaking label becomes `Stop reading` with `VolumeX`.
- Note (`text-xs text-muted-foreground`): `Voice uses your browser's speech features. Pearly records audio when speech recognition isn't available.`

## My Details Screen (`/contact`, nav "My details")

- Layout: single centered `max-w-xl` column, `glass rounded-bubble p-6 sm:p-8`, `animate-fade-rise-lg`.
- Title `My details` + subtitle `Link your own phone and email so we can reach you.`
- Form: `Phone number` (tel) and `Email address` (email) fields, `rounded-xl glass-rim`; `Save details` primary pill full-width on mobile.
- Saved status panel (`glass-rim rounded-2xl border p-4`): rows `Phone` / `Email` with values (`.amount` for phone), email status pill: `Not verified` (`bg-warning/15 text-warning-foreground border-warning/30`) or `Verified` (`bg-success/15 text-success border-success/30`) with `animate-status-flash`.
- Verification block: `Send code` secondary pill; `Verification code` field (inputmode numeric); `Verify email` primary pill. Success line `Email verified` (`text-success text-sm`). Wrong code error `That code is not correct. Try again.` (`text-destructive text-sm`, `role="alert"`).
- Signed-out: same branded sign-in panel as assistant.

## Exact Copy (assert in tests)

- App name: `Pearly`
- Sign-in description: `Reads your invoices and checks the numbers.`
- Sign-in button: `Sign in`
- Sign out button: `Sign out`
- Upload label: `Upload invoice PDF`
- Upload helper: `Only PDF invoices are accepted.`
- Choose button: `Choose PDF`
- Invoice list columns: `Invoice`, `Date`, `Total`, `Review`, `Payment`
- Status badges: `Needs review`, `Ready`, `Approved`
- Payment badges and filters: `Draft`, `Unpaid`, `Paid`
- Empty state: `No invoices yet` — hint: `Upload your first PDF to get started.`
- Pending row: `Reading invoice…`
- Review title: `Review invoice`
- Back link: `Back to invoices`
- Fail banner: `Numbers do not add up — check the fields below.`
- Pass banner: `Totals check passed.`
- Fields: `Vendor`, `Date`, `Tax`, `Total`, line item `Description`, `Quantity`, `Unit price`, `Amount`
- Summary labels: `Items subtotal`, `Tax`, `Total`
- Actions: `Save corrections`, `Approve invoice`, `Mark as Paid`, `Export CSV`
- Nav labels: `Invoices`, `Khata`, `Assistant`, `My details`, `Settings`
- Assistant: title `Assistant`, subtitle `Ask anything about your business.`, `New chat`, `Chats`, placeholder `Ask a business question`, `Send`, pending `Thinking…`, retry `Try again`, empty `Ask your first question to get started.`
- Voice: `Voice language`, options `English`/`Nepali`/`Hindi`/`Maithili`, `Speak`, `Listening…`, `Stop`, `Read aloud`, `Stop reading`, note `Voice uses your browser's speech features. Pearly records audio when speech recognition isn't available.`
- My details: title `My details`, subtitle `Link your own phone and email so we can reach you.`, fields `Phone number`/`Email address`, `Save details`, `Send code`, `Verification code`, `Verify email`, status `Not verified`/`Verified`, success `Email verified`, error `That code is not correct. Try again.`
