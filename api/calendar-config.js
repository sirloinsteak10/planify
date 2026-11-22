// Public OAuth client id for Google sign-in. This is not a client secret:
// the browser has to send it to Google. A value that looks like a client
// secret is refused so it is never handed to the page.

const CLIENT_ID = /^[0-9]+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/;

export function googleClientId() {
  const id = String(process.env.GOOGLE_CLIENT_ID || "").trim();
  if (!CLIENT_ID.test(id)) return "";
  return id;
}

export async function GET() {
  return Response.json(
    { googleClientId: googleClientId() },
    { headers: { "cache-control": "private, no-store" } }
  );
}
