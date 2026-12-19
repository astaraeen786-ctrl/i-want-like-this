import { cn } from "@/lib/utils";
import type { ReactNode } from "react";

/** Centered content column used by every page. */
export function PageContainer({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      data-ocid="page.container"
      className={cn(
        "mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 lg:px-8 lg:py-12",
        className,
      )}
    >
      {children}
    </div>
  );
}

/** Plump white bubble surface: rounded, hairline border, layered plum-tinted shadow. */
export function SurfaceCard({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      data-ocid="page.card"
      className={cn(
        "animate-bubble-pop rounded-bubble border border-border bg-card text-card-foreground shadow-bubble transition-smooth",
        className,
      )}
    >
      {children}
    </section>
  );
}
