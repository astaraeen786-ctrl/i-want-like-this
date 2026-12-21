import { Button } from "@/components/ui/button";
import { Component, type ErrorInfo, type ReactNode } from "react";

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("Pearly encountered an unexpected rendering error.", {
      error,
      errorInfo,
    });
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="flex min-h-dvh items-center justify-center bg-background px-4 py-10 text-foreground">
          <section
            role="alert"
            className="w-full max-w-lg rounded-bubble-lg border border-border bg-pearl p-8 text-center shadow-glow"
          >
            <span
              aria-hidden="true"
              className="mx-auto mb-5 block size-2.5 rounded-full bg-primary"
            />
            <h1 className="font-display text-2xl font-semibold tracking-tight">
              Pearly hit an unexpected error
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Your encrypted local data is unchanged. Reload Pearly to safely
              try again.
            </p>
            <Button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-6 rounded-full bg-primary-gradient text-primary-foreground shadow-subtle"
            >
              Reload Safely
            </Button>
          </section>
        </main>
      );
    }

    return this.props.children;
  }
}
