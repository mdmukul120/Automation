import { hamyraAuthStatus } from "../../../../../lib/hamyra-auth.mjs";
import { BongoError } from "../../../../../lib/bongo.mjs";
import { preflight, success } from "../../../../../lib/hamyra-http.mjs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;
export const OPTIONS = preflight;
// Provider-health inspection always returns JSON/200, with ok and tokenAvailable
// indicating availability. Actual streaming endpoints retain non-2xx errors.
export async function GET() {
  try {
    return success(await hamyraAuthStatus());
  } catch (error) {
    return success({
      ok: false,
      provider: "Hamyra edge",
      tokenAvailable: false,
      error: {
        code: error instanceof BongoError ? error.code : "INTERNAL_ERROR",
        message:
          error instanceof BongoError
            ? error.message
            : "Unable to check streaming authentication.",
      },
    });
  }
}
