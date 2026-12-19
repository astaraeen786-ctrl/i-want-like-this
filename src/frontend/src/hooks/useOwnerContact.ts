import type {
  OwnerContactView,
  OwnerError,
  Result,
  Result_3,
  VerificationRequest,
} from "@/backend";
import { useBackendActor } from "@/lib/actor";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

export const ownerContactKeys = {
  all: ["ownerContact"] as const,
  detail: () => [...ownerContactKeys.all, "detail"] as const,
};

/** Friendly, plain-language message for a backend `OwnerError` variant. */
export function ownerErrorMessage(error: OwnerError): string {
  switch (error) {
    case "notSignedIn":
      return "Please sign in to manage your details.";
    case "invalidPhone":
      return "That phone number does not look right.";
    case "noEmail":
      return "No email is linked to your sign-in yet.";
    case "noPendingCode":
      return "Request a code before verifying.";
    case "wrongCode":
      return "That code is not correct. Try again.";
    case "codeExpired":
      return "That code has expired. Request a new one.";
    default:
      return "Something went wrong. Please try again.";
  }
}

function unwrapOwnerResult(result: Result): OwnerContactView {
  if (result.__kind__ === "ok") return result.ok;
  throw new Error(ownerErrorMessage(result.err));
}

function unwrapVerificationResult(result: Result_3): VerificationRequest {
  if (result.__kind__ === "ok") return result.ok;
  throw new Error(ownerErrorMessage(result.err));
}

/** The signed-in user's own saved contact details, or null when none saved. */
export function useOwnerContact() {
  const { actor, isFetching } = useBackendActor();
  return useQuery<OwnerContactView | null>({
    queryKey: ownerContactKeys.detail(),
    queryFn: async () => {
      if (!actor) return null;
      return actor.getOwnerContact();
    },
    enabled: !!actor && !isFetching,
  });
}

/** Save the caller's phone number. The email comes from the sign-in identity. */
export function useSaveOwnerContact() {
  const { actor } = useBackendActor();
  const queryClient = useQueryClient();
  return useMutation<OwnerContactView, Error, string>({
    mutationFn: async (phone) => {
      if (!actor) throw new Error("Backend is not ready");
      return unwrapOwnerResult(await actor.saveOwnerContact(phone));
    },
    onSuccess: (contact) => {
      queryClient.setQueryData(ownerContactKeys.detail(), contact);
      void queryClient.invalidateQueries({ queryKey: ownerContactKeys.all });
    },
  });
}

/**
 * Send a verification code to the caller's sign-in email. Resolves with the
 * contact plus the code the backend generated so the UI can display it.
 */
export function useRequestEmailVerification() {
  const { actor } = useBackendActor();
  const queryClient = useQueryClient();
  return useMutation<VerificationRequest, Error, void>({
    mutationFn: async () => {
      if (!actor) throw new Error("Backend is not ready");
      return unwrapVerificationResult(await actor.requestEmailVerification());
    },
    onSuccess: ({ contact }) => {
      queryClient.setQueryData(ownerContactKeys.detail(), contact);
      void queryClient.invalidateQueries({ queryKey: ownerContactKeys.all });
    },
  });
}

/** Confirm the caller's email with a submitted code. */
export function useVerifyOwnerEmail() {
  const { actor } = useBackendActor();
  const queryClient = useQueryClient();
  return useMutation<OwnerContactView, Error, string>({
    mutationFn: async (code) => {
      if (!actor) throw new Error("Backend is not ready");
      return unwrapOwnerResult(await actor.verifyOwnerEmail(code));
    },
    onSuccess: (contact) => {
      queryClient.setQueryData(ownerContactKeys.detail(), contact);
      void queryClient.invalidateQueries({ queryKey: ownerContactKeys.all });
    },
  });
}
