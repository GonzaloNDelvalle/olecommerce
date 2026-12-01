"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Image from "next/image";
import { optimizedVideoUrl } from "@/lib/media";

const DESKTOP_QUERY = "(min-width: 768px)";

function subscribe(onChange: () => void) {
  const query = window.matchMedia(DESKTOP_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/**
 * Video de la campaña: a pantalla completa, en loop y sin sonido. Hay una
 * versión horizontal (escritorio) y otra vertical (celular); si falta una se
 * usa la otra. Con "reducir movimiento" no se reproduce y queda la imagen
 * de portada (o el primer cuadro del video).
 * Se pide la versión optimizada a Cloudinary; si falla (por ejemplo, porque
 * todavía se está generando) se usa el archivo original.
 */
export function CampaignMedia({
  imageUrl,
  desktopVideoUrl,
  mobileVideoUrl,
}: {
  imageUrl: string | null;
  desktopVideoUrl: string | null;
  mobileVideoUrl: string | null;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  // El video pesa mucho y está más abajo del primer pantallazo: recién se pide
  // cuando la sección se acerca (con "reducir movimiento" y portada, nunca)
  const [isNear, setIsNear] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    if (imageUrl && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        setIsNear(true);
        observer.disconnect();
      },
      { rootMargin: "300px 0px" }
    );
    observer.observe(container);
    return () => observer.disconnect();
  }, [imageUrl]);
  // En el servidor se asume escritorio; en celulares cambia al hidratar
  const isDesktop = useSyncExternalStore(
    subscribe,
    () => window.matchMedia(DESKTOP_QUERY).matches,
    () => true,
  );
  const originalUrl = isDesktop
    ? (desktopVideoUrl ?? mobileVideoUrl)
    : (mobileVideoUrl ?? desktopVideoUrl);
  // La versión depende del video elegido, igual que la que se genera al subirlo
  const optimizedUrl = originalUrl
    ? optimizedVideoUrl(originalUrl, originalUrl === desktopVideoUrl ? "desktop" : "mobile")
    : null;
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const videoUrl = optimizedUrl !== null && failedUrl === optimizedUrl ? originalUrl : optimizedUrl;

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    // El error puede haber ocurrido antes de hidratar, sin que corriera onError
    if (video.error && videoUrl === optimizedUrl) setFailedUrl(optimizedUrl);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      video.pause();
      video.removeAttribute("autoplay");
    }
  }, [videoUrl, optimizedUrl, isNear]);

  return (
    <div ref={containerRef} className="absolute inset-0 overflow-hidden">
      {/* La portada queda debajo y se ve hasta que el video tiene su primer cuadro:
          no hace falta `poster` (descargaría la foto original sin optimizar) */}
      {imageUrl && <Image src={imageUrl} alt="" fill sizes="100vw" quality={90} className="object-cover" />}
      {isNear && videoUrl && (
        <video
          key={videoUrl}
          ref={videoRef}
          className="absolute inset-0 h-full w-full object-cover"
          src={videoUrl}
          onError={() => setFailedUrl(optimizedUrl)}
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          aria-hidden="true"
          tabIndex={-1}
        />
      )}
    </div>
  );
}
