"use client";

import { useState, type SyntheticEvent } from "react";

const PLACEHOLDER = "/brand/sps-logo-square.png";

function showPlaceholder(event: SyntheticEvent<HTMLImageElement>) {
  if (event.currentTarget.getAttribute("src") !== PLACEHOLDER) event.currentTarget.src = PLACEHOLDER;
}

export default function ImageGallery({ images, name }: { images: string[]; name: string }) {
  const gallery = images.length > 0 ? images : [PLACEHOLDER];
  const [active, setActive] = useState(0);

  return (
    <div>
      {/* Main image */}
      <div className="group relative aspect-[4/3] overflow-hidden border border-slate-300 bg-white shadow-[0_22px_55px_rgba(19,33,44,0.12)]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={gallery[active]} alt={name} className="h-full w-full object-contain transition duration-500 group-hover:scale-[1.02]"
          onError={showPlaceholder} />
      </div>

      {/* Thumbnails */}
      {gallery.length > 1 && (
        <div className="mt-3 grid grid-cols-5 gap-2">
          {gallery.map((src, i) => (
            <button key={src} type="button" aria-label={`Show photo ${i + 1}`} aria-pressed={i === active} onClick={() => setActive(i)}
              className={`aspect-square overflow-hidden border transition ${i === active ? "border-brand-gold" : "border-slate-300 hover:border-brand-blue"}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt={`${name} ${i + 1}`} className="h-full w-full object-contain"
                onError={showPlaceholder} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
