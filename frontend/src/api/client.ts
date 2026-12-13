// Thin fetch wrapper. All requests go to the same origin under /api
// (Vite proxy in dev, Vercel rewrites in production), so cookies just work.

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function apiGet<T>(path: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(`/api${path}`, { signal, credentials: "same-origin" });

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

  return (await res.json()) as T;
}
