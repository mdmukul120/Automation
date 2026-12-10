"use client";
import { useEffect, useRef, useState } from "react";

export default function VideoPlayer({ url }) {
  const ref = useRef(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const video = ref.current;
    let player;
    let disposed = false;
    setError("");
    if (
      /\.m3u8(\?|$)/i.test(url) &&
      !video.canPlayType("application/vnd.apple.mpegurl")
    ) {
      import("hls.js")
        .then(({ default: Hls }) => {
          if (disposed) return;
          if (!Hls.isSupported()) {
            setError(
              "HLS playback is not supported by this browser. Try another server.",
            );
            return;
          }
          player = new Hls({ maxBufferLength: 30 });
          player.on(Hls.Events.ERROR, (_, data) => {
            if (data.fatal)
              setError(
                "This source could not be played. It may be unavailable or block cross-origin playback. Try another server.",
              );
          });
          player.loadSource(url);
          player.attachMedia(video);
          player.on(Hls.Events.MANIFEST_PARSED, () =>
            video.play().catch(() => {}),
          );
        })
        .catch(() =>
          setError(
            "Unable to initialize the video player. Try another server.",
          ),
        );
    } else {
      video.src = url;
      video.play().catch(() => {});
    }
    return () => {
      disposed = true;
      player?.destroy();
      video.pause();
      video.removeAttribute("src");
      video.load();
    };
  }, [url]);
  return (
    <div className="native-player">
      <video
        ref={ref}
        controls
        playsInline
        onError={() =>
          setError(
            "This source is unavailable or unsupported. Try another server.",
          )
        }
      />
      {error && (
        <p role="alert" className="video-error">
          {error}
        </p>
      )}
    </div>
  );
}
