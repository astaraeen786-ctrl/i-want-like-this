import { AuthenticatedApp } from "@/components/InternetIdentity";
import { Layout } from "@/components/Layout";
import AssistantPage from "@/pages/AssistantPage";
import InvoiceReviewPage from "@/pages/InvoiceReviewPage";
import InvoicesPage from "@/pages/InvoicesPage";
import OwnerContactPage from "@/pages/OwnerContactPage";
import {
  Outlet,
  RouterProvider,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";

/**
 * The app shell only mounts inside the authenticated subtree, so a signed-out
 * visitor never sees the nav, principal chip or any invoice content.
 */
function RootLayout() {
  return (
    <Layout>
      <Outlet />
    </Layout>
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

const routeTree = rootRoute.addChildren([
  invoicesRoute,
  reviewRoute,
  assistantRoute,
  contactRoute,
]);

const router = createRouter({ routeTree, defaultPreload: "intent" });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

export default function App() {
  return (
    <AuthenticatedApp
      title="Pearly"
      description="Reads your invoices and checks the numbers."
    >
      <RouterProvider router={router} />
    </AuthenticatedApp>
  );
}
