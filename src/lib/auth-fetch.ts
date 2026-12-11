/** Private API requests use the same encrypted, server-validated session. */
export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  return fetch(input, { ...init, credentials: "same-origin" });
}
