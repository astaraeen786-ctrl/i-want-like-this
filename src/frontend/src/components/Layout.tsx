import { useInternetIdentity } from "@caffeineai/core-infrastructure";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

/** Short principal snippet, e.g. `a3f9…c21e`. */
function shortPrincipal(principal: string): string {
  if (principal.length <= 12) return principal;
  return `${principal.slice(0, 4)}…${principal.slice(-4)}`;
}

const NAV_LINKS = [
  { to: "/", label: "Invoices", ocid: "nav.invoices_link" },
  { to: "/assistant", label: "Assistant", ocid: "nav.assistant_link" },
  { to: "/contact", label: "My details", ocid: "nav.contact_link" },
] as const;

function SignOutButton() {
  const { clear } = useInternetIdentity();
  const queryClient = useQueryClient();
  return (
    <button
      type="button"
      data-ocid="auth.sign_out_button"
      onClick={() => {
        void queryClient.cancelQueries();
        queryClient.clear();
        clear();
      }}
      className="press rounded-full border border-border bg-card px-4 py-1.5 text-sm font-medium text-foreground shadow-subtle transition-smooth hover:bg-muted hover:shadow-lift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
    >
      Sign out
    </button>
  );
}

/** App shell: pearl-dot wordmark, primary nav, principal and sign-out in a soft header. */
export function Layout({ children }: { children: ReactNode }) {
  const { identity } = useInternetIdentity();
  const principal = identity?.getPrincipal().toText() ?? "";

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <header className="sticky top-0 z-30 border-b border-border bg-card/80 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 sm:px-6 lg:px-8">
          <Link
            to="/"
            data-ocid="nav.home_link"
            className="group flex items-center gap-2.5 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            <span
              aria-hidden="true"
              className="size-2.5 rounded-full bg-primary shadow-[0_0_0_3px_oklch(var(--primary)/0.12)] transition-smooth group-hover:shadow-[0_0_0_5px_oklch(var(--primary)/0.16)]"
            />
            <span className="font-display text-xl font-semibold tracking-tight text-foreground">
              Pearly
            </span>
          </Link>
          <nav
            aria-label="Primary"
            className="order-3 flex w-full items-center gap-1 overflow-x-auto sm:order-none sm:w-auto"
          >
            {NAV_LINKS.map((link) => (
              <Link
                key={link.to}
                to={link.to}
                data-ocid={link.ocid}
                activeOptions={{ exact: link.to === "/" }}
                className="rounded-full px-3 py-1.5 text-sm font-medium text-muted-foreground transition-smooth hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                activeProps={{
                  className:
                    "rounded-full px-3 py-1.5 text-sm font-medium text-foreground bg-accent/70 shadow-subtle",
                }}
              >
                {link.label}
              </Link>
            ))}
          </nav>
          <div className="flex items-center gap-3">
            {principal && (
              <span
                data-ocid="auth.principal"
                className="amount hidden rounded-full bg-muted px-3 py-1 text-xs text-muted-foreground sm:inline"
                title={principal}
              >
                {shortPrincipal(principal)}
              </span>
            )}
            <SignOutButton />
          </div>
        </div>
      </header>
      <main className="flex-1">{children}</main>
      <footer className="border-t border-border bg-card/60">
        <div className="mx-auto w-full max-w-5xl px-4 py-5 text-xs text-muted-foreground sm:px-6 lg:px-8">
          © {new Date().getFullYear()}. Built with love using{" "}
          <a
            href={`https://caffeine.ai?utm_source=caffeine-footer&utm_medium=referral&utm_content=${encodeURIComponent(window.location.hostname)}`}
            target="_blank"
            rel="noreferrer"
            className="underline underline-offset-2 transition-smooth hover:text-foreground"
          >
            caffeine.ai
          </a>
        </div>
      </footer>
    </div>
  );
}
