import { useLocalVault } from "@/components/LocalVaultProvider";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { Download, Moon, Sun } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";

const NAV_LINKS = [
  { to: "/", label: "Invoices", ocid: "nav.invoices_link" },
  { to: "/khata", label: "Khata", ocid: "nav.khata_link" },
  { to: "/assistant", label: "Assistant", ocid: "nav.assistant_link" },
  { to: "/contact", label: "My details", ocid: "nav.contact_link" },
  { to: "/settings", label: "Settings", ocid: "nav.settings_link" },
] as const;

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

let pendingInstallPrompt: InstallPromptEvent | null = null;
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    pendingInstallPrompt = event as InstallPromptEvent;
    window.dispatchEvent(new Event("pearlyinstallpromptready"));
  });
}

function LockVaultButton() {
  const { lock } = useLocalVault();
  const queryClient = useQueryClient();
  return (
    <button
      type="button"
      data-ocid="auth.lock_button"
      onClick={() => {
        void queryClient.cancelQueries();
        queryClient.clear();
        lock();
      }}
      className="press rounded-full border border-border bg-card px-4 py-1.5 text-sm font-medium text-foreground shadow-subtle transition-smooth hover:bg-muted hover:shadow-lift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
    >
      Lock vault
    </button>
  );
}

/** App shell: pearl-dot wordmark, primary nav, principal and sign-out in a soft header. */
export function Layout({ children }: { children: ReactNode }) {
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  });
  const navigate = useNavigate();
  const [moonMode, setMoonMode] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(
    () => pendingInstallPrompt,
  );
  const touchStart = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const handlePromptReady = () => setInstallPrompt(pendingInstallPrompt);
    const handleInstalled = () => {
      pendingInstallPrompt = null;
      setInstallPrompt(null);
    };
    window.addEventListener("pearlyinstallpromptready", handlePromptReady);
    window.addEventListener("appinstalled", handleInstalled);
    return () => {
      window.removeEventListener("pearlyinstallpromptready", handlePromptReady);
      window.removeEventListener("appinstalled", handleInstalled);
    };
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", moonMode);
  }, [moonMode]);

  const handleTouchEnd = (event: React.TouchEvent<HTMLElement>) => {
    const start = touchStart.current;
    touchStart.current = null;
    const end = event.changedTouches[0];
    if (!start || !end) return;
    const dx = end.clientX - start.x;
    const dy = end.clientY - start.y;
    if (Math.abs(dx) < 85 || Math.abs(dx) < Math.abs(dy) * 1.25) return;
    const target = event.target;
    if (
      target instanceof Element &&
      target.closest(
        "input, textarea, select, button, a, [contenteditable=true]",
      )
    ) {
      return;
    }
    const routes = [
      "/",
      "/khata",
      "/assistant",
      "/contact",
      "/settings",
    ] as const;
    const currentIndex = routes.indexOf(
      pathname === "/" ||
        pathname === "/khata" ||
        pathname === "/assistant" ||
        pathname === "/contact" ||
        pathname === "/settings"
        ? pathname
        : "/",
    );
    const nextIndex = Math.max(
      0,
      Math.min(routes.length - 1, currentIndex + (dx < 0 ? 1 : -1)),
    );
    if (nextIndex !== currentIndex) void navigate({ to: routes[nextIndex] });
  };

  return (
    <div className="flex min-h-dvh flex-col bg-transparent">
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
            className="order-3 flex w-full items-center justify-center gap-1 overflow-x-auto rounded-full border border-primary/15 bg-card/75 p-1.5 shadow-bubble backdrop-blur-xl sm:order-none sm:w-auto sm:border-0 sm:bg-transparent sm:p-0 sm:shadow-none sm:backdrop-blur-none max-sm:fixed max-sm:bottom-3 max-sm:left-1/2 max-sm:z-50 max-sm:w-[calc(100%-2rem)] max-sm:-translate-x-1/2"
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
            {installPrompt && (
              <button
                type="button"
                data-ocid="pwa.install_button"
                onClick={async () => {
                  await installPrompt.prompt();
                  await installPrompt.userChoice;
                  pendingInstallPrompt = null;
                  setInstallPrompt(null);
                }}
                className="press inline-flex h-9 items-center gap-2 rounded-full bg-primary-gradient px-3 text-xs font-medium text-primary-foreground shadow-subtle transition-smooth hover:shadow-lift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                <Download className="size-4" aria-hidden="true" />
                Install App
              </button>
            )}
            <button
              type="button"
              data-ocid="theme.toggle"
              title={moonMode ? "Day Glass" : "Moon Mode"}
              aria-label={
                moonMode ? "Switch to Day Glass" : "Switch to Moon Mode"
              }
              aria-pressed={moonMode}
              onClick={() => setMoonMode((mode) => !mode)}
              className="press inline-flex h-9 items-center justify-center gap-2 rounded-full border border-border bg-card px-3 text-xs font-medium text-foreground transition-smooth hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              {moonMode ? (
                <Sun className="size-4" aria-hidden="true" />
              ) : (
                <Moon className="size-4" aria-hidden="true" />
              )}
              <span className="hidden sm:inline">
                {moonMode ? "Day Glass" : "Moon Mode"}
              </span>
            </button>
            <span className="hidden rounded-full bg-muted px-3 py-1 text-xs text-muted-foreground sm:inline">
              Local vault
            </span>
            <LockVaultButton />
          </div>
        </div>
      </header>
      <main
        className="flex-1 pb-20 sm:pb-0"
        onTouchStart={(event) => {
          const touch = event.touches[0];
          touchStart.current = touch
            ? { x: touch.clientX, y: touch.clientY }
            : null;
        }}
        onTouchEnd={handleTouchEnd}
      >
        <div key={pathname} className="page-transition">
          {children}
        </div>
      </main>
      <footer className="border-t border-border bg-card/60">
        <div className="mx-auto w-full max-w-5xl px-4 py-5 text-xs text-muted-foreground sm:px-6 lg:px-8">
          © {new Date().getFullYear()} Pearly. Your data stays encrypted on this
          device.
        </div>
      </footer>
    </div>
  );
}
