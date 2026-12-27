import { getDb } from "../../../server/db.ts";
import { handle } from "../../../server/router.ts";

/** The Expo web preview runs on another port. Native apps do not use CORS. */
const PREVIEW_ORIGIN = "http://localhost:8081";

function withCors(request: Request, response: Response): Response {
  if (process.env.DEMO_AUTH !== "1" && process.env.NODE_ENV === "production") return response;
  if (request.headers.get("origin") !== PREVIEW_ORIGIN) return response;
  response.headers.set("access-control-allow-origin", PREVIEW_ORIGIN);
  response.headers.set("access-control-allow-headers", "authorization, content-type, x-client");
  response.headers.set("access-control-allow-methods", "DELETE, GET, POST, PUT");
  response.headers.set("vary", "origin");
  return response;
}

async function route(request: Request): Promise<Response> {
  return withCors(request, await handle(request, getDb(), Date.now()));
}

export { route as DELETE, route as GET, route as POST, route as PUT };

export function OPTIONS(request: Request): Response {
  return withCors(request, new Response(null, { status: 204 }));
}
