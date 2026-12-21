import type { ContactProfile } from "@/types";
import { MailQuestion } from "lucide-react";

/** Saved phone/email summary, encrypted in this browser's local vault. */
export function ContactStatus({ contact }: { contact: ContactProfile }) {
  return (
    <div
      data-ocid="contact.status_panel"
      className="glass-rim rounded-2xl border border-border p-4"
    >
      <dl className="space-y-3">
        <div className="flex items-baseline justify-between gap-4">
          <dt className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Phone
          </dt>
          <dd className="flex min-w-0 items-center gap-2">
            <span className="amount min-w-0 truncate text-sm text-foreground">
              {contact.phone || "—"}
            </span>
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-4">
          <dt className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Email
          </dt>
          <dd className="flex min-w-0 items-center gap-2">
            <span className="min-w-0 truncate text-sm text-foreground">
              {contact.email || "—"}
            </span>
          </dd>
        </div>
      </dl>
      <p className="mt-4 border-t border-border pt-3 text-xs text-muted-foreground">
        Saved only in this browser’s encrypted vault.
      </p>
    </div>
  );
}

/** Shown when the caller has not saved any contact details yet. */
export function ContactEmpty() {
  return (
    <div
      data-ocid="contact.empty_state"
      className="glass-rim flex items-center gap-3 rounded-2xl border border-border p-4 text-sm text-muted-foreground"
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent text-accent-foreground">
        <MailQuestion className="size-4" aria-hidden="true" />
      </span>
      No local contact details yet. Add a phone number or email above.
    </div>
  );
}
