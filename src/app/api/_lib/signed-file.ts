import { NO_STORE } from "./json-route";

type SignedFile = { status: 302; url: string; cacheControl: string } | { status: 403 | 404 };

export function signedFileResponse(file: SignedFile, forbidden: string): Response {
  if (file.status === 302) {
    const headers = { location: file.url, "cache-control": file.cacheControl };
    return new Response(null, { status: 302, headers });
  }
  return file.status === 404
    ? new Response("No existe", { status: 404, headers: NO_STORE })
    : new Response(forbidden, { status: 403, headers: NO_STORE });
}
