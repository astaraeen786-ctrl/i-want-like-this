import { Layout } from "@/components/Layout";
import { LocalVaultProvider } from "@/components/LocalVaultProvider";
import AssistantPage from "@/pages/AssistantPage";
import InvoiceReviewPage from "@/pages/InvoiceReviewPage";
import InvoicesPage from "@/pages/InvoicesPage";
import OwnerContactPage from "@/pages/OwnerContactPage";
import SettingsPage from "@/pages/SettingsPage";
import SharedInvoicePage from "@/pages/SharedInvoicePage";
import {
  Outlet,
  RouterProvider,
  createRootRoute,
  createRoute,
  createRouter,
  useRouterState,
} from "@tanstack/react-router";

/**
 * The app shell only mounts inside the authenticated subtree, so a signed-out
 * visitor never sees the nav, principal chip or any invoice content.
 */
function RootLayout() {
  const isPublicInvoice = useRouterState({
    select: (state) => state.location.pathname === "/view",
  });
  if (isPublicInvoice) return <Outlet />;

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
  return <RouterProvider router={router} />;
}
