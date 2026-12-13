import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { fetchCurrentUser, login, logout, register, type User } from "../../api/auth";

// The current user lives in the TanStack Query cache under one key, so every component that asks
// (header, protected routes, auth pages) shares one request and updates together.
const currentUserKey = ["auth", "me"];

/** The signed-in user: data is the user, null for a guest, undefined while the first check is loading. */
export function useCurrentUser() {
  return useQuery({
    queryKey: currentUserKey,
    queryFn: ({ signal }) => fetchCurrentUser(signal),
    staleTime: 5 * 60_000,
  });
}

/** Sign in. On success the cache holds the user, so the header updates without another request. */
export function useLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: login,
    onSuccess: (user) => queryClient.setQueryData<User | null>(currentUserKey, user),
  });
}

/** Create an account; the backend signs the new user in straight away. */
export function useRegister() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: register,
    onSuccess: (user) => queryClient.setQueryData<User | null>(currentUserKey, user),
  });
}

/** Sign out, and forget everything cached for the previous user. */
export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: logout,
    onSuccess: () => {
      queryClient.setQueryData<User | null>(currentUserKey, null);
      // Data that belongs to an account (orders, ...) is cached under the "account" key prefix.
      queryClient.removeQueries({ queryKey: ["account"] });
    },
  });
}
