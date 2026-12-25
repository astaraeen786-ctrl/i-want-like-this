import { Layout } from "@/components/Layout";
import { LocalVaultProvider } from "@/components/LocalVaultProvider";
import {
  Outlet,
  RouterProvider,
  createRootRoute,
  createRoute,
  createRouter,
  useRouterState,
} from "@tanstack/react-router";
import { Suspense, lazy } from "react";

const AssistantPage = lazy(() => import("@/pages/AssistantPage"));
const InvoiceReviewPage = lazy(() => import("@/pages/InvoiceReviewPage"));
const InvoicesPage = lazy(() => import("@/pages/InvoicesPage"));
const OwnerContactPage = lazy(() => import("@/pages/OwnerContactPage"));
const SettingsPage = lazy(() => import("@/pages/SettingsPage"));
const SharedInvoicePage = lazy(() => import("@/pages/SharedInvoicePage"));

/**
 * The app shell only mounts inside the authenticated subtree, so a signed-out
 * visitor never sees the nav, principal chip or any invoice content.
 */
function RootLayout() {
  const { pathname, isPublicInvoice } = useRouterState({
    select: (state) => ({
      pathname: state.location.pathname,
      isPublicInvoice: state.location.pathname === "/view",
    }),
  });
  if (isPublicInvoice) {
    return (
      <div key={pathname} className="page-transition">
        <Outlet />
      </div>
    );
  }

  return (
    <LocalVaultProvider>
      <Layout>
        <Outlet />
      </Layout>
    </LocalVaultProvider>
  );
}

const rootRoute = createRootRoute({ component: RootLayout });

const invoicesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: InvoicesPage,
});

const khataRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/khata",
  component: InvoicesPage,
});

const reviewRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/invoices/$id",
  component: InvoiceReviewPage,
});

const assistantRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/assistant",
  component: AssistantPage,
});

const contactRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/contact",
  component: OwnerContactPage,
});

const settingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/settings",
  component: SettingsPage,
});

const publicInvoiceRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/view",
  component: SharedInvoicePage,
});

const routeTree = rootRoute.addChildren([
  invoicesRoute,
  khataRoute,
  reviewRoute,
  assistantRoute,
  contactRoute,
  settingsRoute,
  publicInvoiceRoute,
]);

const router = createRouter({ routeTree, defaultPreload: "intent" });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

export default function App() {
  return (
    <Suspense
      fallback={
        <output
          className="min-h-screen bg-background p-8 text-center text-sm text-muted-foreground"
          aria-live="polite"
        >
          Loading Pearly…
        </output>
      }
    >
      <RouterProvider router={router} />
    </Suspense>
  );
}
