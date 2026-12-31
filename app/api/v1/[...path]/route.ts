import { connection } from "next/server";
import { handleMockRequest } from "@/lib/mock/router";

/** The mock API. It answers only when MOCK_API=1; otherwise every address here is a 404. */
async function handle(request: Request, context: RouteContext<"/api/v1/[...path]">) {
  // Read MOCK_API when a request arrives, never at build time.
  await connection();
  const { path } = await context.params;
  return handleMockRequest(request, path);
}

export { handle as DELETE, handle as GET, handle as PATCH, handle as POST, handle as PUT };
