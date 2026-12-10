import {
  streamingQuery,
  getStreamingTitle,
} from "../../../../../lib/hamyra-streams.mjs";
import {
  preflight,
  success,
  failure,
} from "../../../../../lib/hamyra-http.mjs";
export const dynamic = "force-dynamic";
export const maxDuration = 90;
export const OPTIONS = preflight;
export async function GET(request) {
  try {
    return success(
      await getStreamingTitle(
        streamingQuery(new URL(request.url).searchParams),
      ),
    );
  } catch (error) {
    return failure(error);
  }
}
