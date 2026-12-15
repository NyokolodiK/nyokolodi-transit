export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status = 0) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

interface PostJsonOptions {
  signal?: AbortSignal;
}

/**
 * Small JSON POST helper shared by the client-side API modules so every
 * endpoint surfaces the same error shape to React Query.
 */
export async function postJson<T>(
  path: string,
  body: unknown,
  options: PostJsonOptions = {}
): Promise<T> {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: options.signal,
  });

  if (!response.ok) {
    const data = (await response.json().catch(() => ({}))) as { error?: string };
    throw new ApiError(
      data.error || "Something went wrong. Please try again.",
      response.status
    );
  }

  return (await response.json()) as T;
}
