import type { Invoice } from "@/backend";
import { useBackendActor } from "@/lib/actor";
import { extractPdfText } from "@/lib/pdf-text";
import {
  getCachedConfig,
  loadConfig,
  useInternetIdentity,
} from "@caffeineai/core-infrastructure";
import { StorageClient } from "@caffeineai/object-storage";
import { HttpAgent } from "@icp-sdk/core/agent";
import { useCallback, useState } from "react";
import { useUploadInvoice } from "./useQueries";

export type UploadPhase = "idle" | "reading" | "uploading" | "saving";

export interface UploadState {
  phase: UploadPhase;
  progress: number;
  fileName: string | null;
}

const IDLE: UploadState = { phase: "idle", progress: 0, fileName: null };

/** Upper bound on browser-side PDF text extraction before we proceed with empty text. */
const EXTRACT_TIMEOUT_MS = 15_000;

/** Reject a promise that does not settle within `ms`, so the chain never hangs. */
function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Timed out")), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

/**
 * Upload an invoice PDF end to end:
 *  1. extract its text in the browser (bounded, falls back to empty text),
 *  2. store the bytes through the platform object-storage client to get a hash,
 *  3. create the invoice record with `uploadInvoice(fileName, fileHash, pdfText)`.
 *
 * The model call happens in the backend; this hook only supplies the text.
 */
export function useUploadInvoicePdf() {
  const { actor } = useBackendActor();
  const { identity } = useInternetIdentity();
  const upload = useUploadInvoice();
  const [state, setState] = useState<UploadState>(IDLE);
  const [localError, setLocalError] = useState<Error | null>(null);

  const uploadPdf = useCallback(
    async (file: File): Promise<Invoice> => {
      if (!actor) throw new Error("Backend is not ready");
      setLocalError(null);
      setState({ phase: "reading", progress: 0, fileName: file.name });

      try {
        // Empty text is allowed: the backend flags unreadable invoices for review.
        // Bound the extraction so a stuck stream never blocks the upload.
        const pdfText = await withTimeout(
          extractPdfText(file),
          EXTRACT_TIMEOUT_MS,
        ).catch(() => "");

        setState({ phase: "uploading", progress: 0, fileName: file.name });

        const config = getCachedConfig() ?? (await loadConfig());
        if (
          !config.storage_gateway_url ||
          config.storage_gateway_url === "nogateway"
        ) {
          throw new Error(
            "File storage is not configured. Please try again in a moment.",
          );
        }

        const agent = new HttpAgent({
          host: config.backend_host,
          identity,
        });
        if (config.backend_host?.includes("localhost")) {
          await agent.fetchRootKey().catch(() => undefined);
        }

        const storageClient = new StorageClient(
          config.bucket_name,
          config.storage_gateway_url,
          config.backend_canister_id,
          config.project_id,
          agent,
        );

        const bytes = new Uint8Array(await file.arrayBuffer());
        const { hash: fileHash } = await storageClient.putFile(
          bytes,
          (percentage) =>
            setState({
              phase: "uploading",
              progress: percentage,
              fileName: file.name,
            }),
          file.type || "application/pdf",
          file.name,
        );

        setState({ phase: "saving", progress: 100, fileName: file.name });
        return await upload.mutateAsync({
          fileName: file.name,
          fileHash,
          pdfText,
        });
      } catch (error) {
        const normalized =
          error instanceof Error
            ? error
            : new Error("Upload failed. Please try again.");
        setLocalError(normalized);
        throw normalized;
      } finally {
        setState(IDLE);
      }
    },
    [actor, identity, upload],
  );

  return {
    uploadPdf,
    state,
    isPending: state.phase !== "idle",
    error: localError ?? upload.error,
    reset: () => {
      setLocalError(null);
      upload.reset();
    },
  };
}
