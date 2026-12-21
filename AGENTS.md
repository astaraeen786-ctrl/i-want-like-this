# Project Guidance

- Product name: Pearly. Preserve the visual system and interaction rules in `DESIGN.md`.
- The app is a standalone React + Vite SPA deployed to Netlify.
- All persistent invoices, PDF attachments, contacts, conversations, and settings must be encrypted with Web Crypto AES-GCM before being written to IndexedDB.
- Never persist vault passphrases or plaintext invoice data in localStorage, sessionStorage, URLs, or external databases.
- Derive the local AES key from the user passphrase with PBKDF2; keep the unlocked key in memory only.
- Local Ollama is the default AI endpoint and model (`http://localhost:11434/api/chat`, `qwen2.5:7b`). Require explicit consent before sending invoice text to a non-local endpoint, and show a useful manual-review fallback when AI is unavailable.
- Contact details are local profile data; there is no email verification or account server.
- Shared invoice links contain authenticated encrypted invoice data; keep the decryption key in the URL fragment.
- Keep the app standalone; do not add backend runtime or external database dependencies.
- Prefer plain-language errors, accessible labels, reduced-motion support, and existing Pearly design tokens.

## Validation

- Build: `npm run build`
- Typecheck: `npm run typecheck`
- Lint: `npm run check`
