import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import ReactDOM from "react-dom/client";
import App from "./App";
import { ErrorBoundary } from "./components/ErrorBoundary";
import "./index.css";

async function requestPersistentStorage(): Promise<void> {
  try {
    if (navigator.storage?.persist) await navigator.storage.persist();
  } catch {
    // Persistent storage is best-effort and may be denied by the browser.
  }
}

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker
      .register("/sw.js")
      .then((registration) => registration.update())
      .catch(() => undefined);
  });
}
void requestPersistentStorage();

async function consumeShareTarget(): Promise<void> {
  if (!("caches" in window)) return;
  try {
    const cache = await caches.open("pearly-v6");
    const response = await cache.match("/__pearly-share-target");
    if (!response) return;
    const blob = await response.blob();
    const contentType = response.headers.get("Content-Type") ?? blob.type;
    const file = new File([blob], "shared-invoice", {
      type: contentType,
    });
    await cache.delete("/__pearly-share-target");
    window.dispatchEvent(
      new CustomEvent<File>("pearly-share-target", { detail: file }),
    );
  } catch {
    // Shared-file handoff is optional.
  }
}
void consumeShareTarget();

const queryClient = new QueryClient();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <ErrorBoundary>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </ErrorBoundary>,
);
