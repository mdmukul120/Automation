import { hamyraAuthStatus } from "../../../../../lib/hamyra-auth.mjs";
import {
  preflight,
  success,
  failure,
} from "../../../../../lib/hamyra-http.mjs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;
export const OPTIONS = preflight;
export async function GET() {
  try {
    return success(await hamyraAuthStatus());
  } catch (error) {
    return failure(error);
  }
}
