"use client";

import { useEffect } from "react";

/** Counts a view once per page load. */
export default function ViewPing({ id }: { id: string }) {
  useEffect(() => {
    const timer = setTimeout(() => {
      fetch("/api/views", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
        keepalive: true,
      }).catch(() => {});
    }, 1200);

    return () => clearTimeout(timer);
  }, [id]);

  return null;
}
