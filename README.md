# Pearly — Zero-Knowledge Invoicing, Khata Ledger & AI Business Manager

Privacy-first, local-first financial operations web application built on **React, TypeScript, Vite, Tailwind CSS, Web Crypto API (PBKDF2 + AES-GCM-256), BigInt minor-unit ledger math, and Cloudflare Pages Functions**.

## Core Highlights
- **Zero-Knowledge Encrypted Vault:** Invoices, Khata balances, payment QRs, and assistant chats stay encrypted locally in IndexedDB.
- **Exact BigInt Currency Ledger:** Eliminates floating-point rounding bugs across multi-currency Khata statements.
- **Encrypted Share Links:** `/view#key=...` keeps decryption keys strictly in the URL fragment.
- **Multilingual Voice & Action AI Manager:** Supports English, Hindi, Nepali, Maithili, and Malayalam with CSV export and WhatsApp/Email sharing.

## Quick Start
```bash
cd src/frontend && npm install && npm run build
```
