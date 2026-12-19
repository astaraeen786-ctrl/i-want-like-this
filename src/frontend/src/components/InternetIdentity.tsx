import { useInternetIdentity } from "@caffeineai/core-infrastructure";
import {
  QueryClient,
  QueryClientProvider,
  useQueryClient,
} from "@tanstack/react-query";
import { type ReactNode, useEffect, useState } from "react";

export function SignInButton({ className }: { className?: string }) {
  const { identity, login, clear, isInitializing, isLoggingIn, isLoginError } =
    useInternetIdentity();
  const queryClient = useQueryClient();
  const authenticated = !!identity && !identity.getPrincipal().isAnonymous();
  let label = authenticated ? "Sign out" : "Sign in";
  if (isInitializing) {
    label = "Loading sign-in…";
  } else if (isLoggingIn) {
    label = "Signing in…";
  }
  return (
    <div className="flex flex-col items-center gap-2">
      <button
        type="button"
        data-ocid="auth.button"
        className={className}
        disabled={isInitializing || isLoggingIn}
        onClick={() => {
          if (authenticated) {
            // Drop every cached query before the identity clears so a previous
            // user's invoices can never flash on the signed-out screen.
            void queryClient.cancelQueries();
            queryClient.clear();
            clear();
          } else {
            // Keep the popup inside the user's activation frame: no await before login.
            login();
          }
        }}
      >
        {label}
      </button>
      {isLoginError && (
        <p
          role="alert"
          data-ocid="auth.error_state"
          className="text-sm text-destructive"
        >
          Sign-in did not complete. Please try again.
        </p>
      )}
    </div>
  );
}

/** Each signed-in principal gets its own mounted cache boundary. */
function PrivateQueryBoundary({ children }: { children: ReactNode }) {
  const [queries] = useState(() => new QueryClient());
  useEffect(
    () => () => {
      void queries.cancelQueries();
      queries.clear();
    },
    [queries],
  );
  return <QueryClientProvider client={queries}>{children}</QueryClientProvider>;
}

/**
 * Mount private queries only after sign-in, and isolate their cache when the
 * principal changes. The signed-out branch renders only the fallback, so no
 * private page, hook or invoice content is mounted while signed out.
 */
export function RequireSignIn({
  children,
  fallback,
}: {
  children: ReactNode;
  fallback?: ReactNode;
}) {
  const { identity, isInitializing, isLoggingIn } = useInternetIdentity();
  const principal =
    identity && !identity.getPrincipal().isAnonymous()
      ? identity.getPrincipal().toText()
      : undefined;
  if (isInitializing || isLoggingIn) {
    return (
      <output
        data-ocid="auth.loading_state"
        className="flex min-h-dvh items-center justify-center bg-background bg-paper-grain text-sm text-muted-foreground"
      >
        Loading your session…
      </output>
    );
  }
  if (principal === undefined) {
    return <>{fallback ?? <SignInButton />}</>;
  }
  return (
    <PrivateQueryBoundary key={principal}>{children}</PrivateQueryBoundary>
  );
}

/** Complete first-generation private-app entry point: branded copy cannot remove the sign-in action. */
export function AuthenticatedApp({
  children,
  title = "Sign in to continue",
  description = "Sign in with Internet Identity to access your private workspace.",
  className,
  buttonClassName,
}: {
  children: ReactNode;
  title?: string;
  description?: string;
  className?: string;
  buttonClassName?: string;
}) {
  return (
    <RequireSignIn
      fallback={
        <section
          aria-label="Sign in"
          data-ocid="auth.panel"
          className={
            className ??
            "flex min-h-dvh flex-col items-center justify-center bg-background bg-paper-grain px-6 text-center text-foreground"
          }
        >
          <div className="animate-fade-rise-lg glow-soft w-full max-w-md rounded-bubble-lg border border-border bg-pearl p-8 shadow-glow sm:p-10">
            <div className="mb-6 flex items-center justify-center gap-2.5">
              <span
                aria-hidden="true"
                className="size-2.5 rounded-full bg-primary shadow-[0_0_0_3px_oklch(var(--glow-primary)/0.12)]"
              />
              <span className="font-display text-xl font-semibold tracking-tight text-foreground">
                Pearly
              </span>
            </div>
            <h1 className="font-display text-3xl font-semibold tracking-tight text-foreground">
              {title}
            </h1>
            {description && (
              <p className="mx-auto mt-3 max-w-sm text-sm text-muted-foreground">
                {description}
              </p>
            )}
            <div className="mt-7">
              <SignInButton
                className={
                  buttonClassName ??
                  "press w-full rounded-full bg-primary-gradient px-6 py-3 text-sm font-medium text-primary-foreground shadow-subtle transition-smooth hover:shadow-lift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-60"
                }
              />
            </div>
          </div>
        </section>
      }
    >
      {children}
    </RequireSignIn>
  );
}
