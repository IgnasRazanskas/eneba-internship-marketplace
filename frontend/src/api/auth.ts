// Types and calls for the auth endpoints. Shapes mirror backend/internal/auth/model.go.
// The session itself is an httpOnly cookie: this code never sees or stores a token.
import { apiGet, apiPost } from "./client";

export type User = {
  id: number;
  email: string;
};

type UserResponse = { user: User | null };

export type Credentials = {
  email: string;
  password: string;
};

/** The signed-in user, or null for a guest. */
export async function fetchCurrentUser(signal?: AbortSignal): Promise<User | null> {
  const res = await apiGet<UserResponse>("/auth/me", signal);
  return res.user;
}

export async function login(credentials: Credentials): Promise<User> {
  const res = await apiPost<UserResponse>("/auth/login", credentials);
  return res.user!; // a successful login always returns the user
}

export async function register(credentials: Credentials): Promise<User> {
  const res = await apiPost<UserResponse>("/auth/register", credentials);
  return res.user!;
}

export function logout(): Promise<void> {
  return apiPost<void>("/auth/logout");
}
