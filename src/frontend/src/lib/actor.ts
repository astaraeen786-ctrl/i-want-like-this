import { createActor } from "@/backend";
import { useActor } from "@caffeineai/core-infrastructure";

/**
 * Typed accessor for the generated backend actor. Always call at the top level
 * of a hook — never inside a query or mutation callback.
 */
export function useBackendActor() {
  return useActor(createActor);
}
