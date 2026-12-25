import { getLocalContact, saveLocalContact } from "@/services/localContacts";
import type { ContactProfile } from "@/types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

export const ownerContactKeys = {
  all: ["contact"] as const,
  detail: () => [...ownerContactKeys.all, "detail"] as const,
};

export function useOwnerContact() {
  return useQuery<ContactProfile | null>({
    queryKey: ownerContactKeys.detail(),
    queryFn: getLocalContact,
  });
}

export interface SaveContactInput {
  phone: string;
  email: string;
  paymentQrDataUrl: string;
}

export function useSaveOwnerContact() {
  const queryClient = useQueryClient();
  return useMutation<ContactProfile, Error, SaveContactInput>({
    mutationFn: ({ phone, email, paymentQrDataUrl }) =>
      saveLocalContact(phone, email, paymentQrDataUrl),
    onSuccess: (contact) => {
      queryClient.setQueryData(ownerContactKeys.detail(), contact);
      void queryClient.invalidateQueries({ queryKey: ownerContactKeys.all });
    },
  });
}
