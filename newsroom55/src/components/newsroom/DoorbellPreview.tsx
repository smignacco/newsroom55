"use client";

import { useState } from "react";

export function DoorbellPreview({ eventId }: { eventId: number }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    <div className="nr-doorbell-preview" data-testid="doorbell-preview">
      {/* An unoptimized, same-origin image is required for the authenticated MJPEG connection. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/api/doorbell/camera?v=${eventId}`} alt="Caméra d’entrée en direct" onError={() => setFailed(true)} />
      <span className="nr-doorbell-badge">SONNETTE · ENTRÉE</span>
    </div>
  );
}
