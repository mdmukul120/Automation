"use client";

import { useState } from "react";

export default function ShareRow({ url, openUrl }: { url: string; openUrl: string | null }) {
  const [copied, setCopied] = useState(false);
  const [shareUrl, setShareUrl] = useState(url);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const share = async () => {
    const target = openUrl ?? shareUrl;
    if (navigator.share) {
      try {
        await navigator.share({ title: document.title, url: target });
        return;
      } catch {
        /* user dismissed */
      }
    }
    window.open(target, "_blank", "noopener,noreferrer");
  };

  return (
    <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 22 }}>
      {openUrl && (
        <a className="btn" href={openUrl} target="_blank" rel="noopener noreferrer">
          ▶ লিংক খুলুন
        </a>
      )}
      <button type="button" className="btn ghost" onClick={share}>
        ↗ শেয়ার
      </button>
      <button type="button" className="btn ghost" onClick={copy} onMouseEnter={() => setShareUrl(window.location.href)}>
        {copied ? "✓ কপি হয়েছে" : "⧉ লিংক কপি"}
      </button>
    </div>
  );
}
