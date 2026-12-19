import type { OwnerContactView } from "@/backend";
import { cn } from "@/lib/utils";
import { MailQuestion } from "lucide-react";

/** Saved phone/email summary with the phone and email status pills. */
export function ContactStatus({ contact }: { contact: OwnerContactView }) {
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
            {contact.phoneProvided && (
              <span
                data-ocid="contact.phone_status"
                className="shrink-0 rounded-full border border-success/30 bg-success/15 px-2.5 py-0.5 text-xs font-medium text-success"
              >
                Provided
              </span>
            )}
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
            <EmailStatusPill verified={contact.emailVerified} />
          </dd>
        </div>
      </dl>
    </div>
  );
}

function EmailStatusPill({ verified }: { verified: boolean }) {
  return (
    <span
      data-ocid="contact.email_status"
      className={cn(
        "animate-status-flash shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-medium",
        verified
          ? "border-success/30 bg-success/15 text-success"
          : "border-warning/30 bg-warning/15 text-warning-foreground",
      )}
    >
      {verified ? "Verified" : "Not verified"}
    </span>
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
      Your details are not linked yet. Add a phone number above.
    </div>
  );
}
