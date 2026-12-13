// Thin fetch wrapper. All requests go to the same origin under /api
// (Vite proxy in dev, Vercel rewrites in production), so the session cookie is sent automatically.

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, init: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, { ...init, credentials: "same-origin" });

  if (!res.ok) {
    // The backend always answers errors as {"error": "..."}; fall back to the status text.
    let message = res.statusText || "Request failed";
    try {
      const body = (await res.json()) as { error?: string };
      if (body.error) message = body.error;
    } catch {
      // not JSON — keep the fallback message
    }
    throw new ApiError(res.status, message);
  }

  if (res.status === 204) {
    return undefined as T; // No Content, e.g. logout
  }
  return (await res.json()) as T;
}

export function apiGet<T>(path: string, signal?: AbortSignal): Promise<T> {
  return request<T>(path, { signal });
}

export function apiPost<T>(path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  return request<T>(path, {
    method: "POST",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
  });
}
