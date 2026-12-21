import { getAppSettings, saveAppSettings } from "@/services/settings";
import type { AppSettings } from "@/types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

export const settingsKey = ["settings"] as const;

export function useAppSettings() {
  return useQuery<AppSettings>({
    queryKey: settingsKey,
    queryFn: getAppSettings,
  });
}

export function useSaveAppSettings() {
  const queryClient = useQueryClient();
  return useMutation<AppSettings, Error, AppSettings>({
    mutationFn: saveAppSettings,
    onSuccess: (settings) => {
      queryClient.setQueryData(settingsKey, settings);
    },
  });
}
