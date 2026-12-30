/** `fetch` for the app's own API. A session that has run out leads back to the sign-in page. */
export async function api(path: string, init?: RequestInit) {
  const response = await fetch(path, init)
  if (response.status === 401) location.assign('/login')
  return response
}

/** Sends JSON. Resolves to null when the server cannot be reached. */
export const sendJson = (method: 'POST' | 'PATCH' | 'PUT', path: string, body: unknown) =>
  api(path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null)
