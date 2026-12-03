"use client";

import { useEffect, useRef } from "react";
import Image from "next/image";
import { X } from "lucide-react";
import { NewsletterForm } from "@/modules/newsletter/NewsletterForm";

/** Cerrado en esta visita (se vuelve a mostrar en la próxima). */
const DISMISSED_KEY = "ol-popup-closed";
/** Ya se suscribió desde este navegador: no se muestra más. */
const SUBSCRIBED_KEY = "ol-popup-subscribed";
/**
 * Se abre cuando la visita ya mostró interés: tras unos segundos o al bajar una
 * pantalla. Abrirlo al llegar tapa el contenido y Google lo penaliza en celular
 * como "intersticial intrusivo" (F5-08).
 */
const OPEN_DELAY_MS = 10_000;
const OPEN_SCROLL_SCREENS = 1;

function readFlag(storage: "sessionStorage" | "localStorage", key: string): boolean {
  try {
    return window[storage].getItem(key) !== null;
  } catch {
    return false;
  }
}

function writeFlag(storage: "sessionStorage" | "localStorage", key: string) {
  try {
    window[storage].setItem(key, "1");
  } catch {
    // Sin almacenamiento (modo privado): solo se pierde el recuerdo
  }
}

interface WelcomePopupProps {
  imageUrl: string | null;
  title: string;
  text: string;
  buttonLabel: string;
  legalText: string;
}

/**
 * Pop-up de la portada, con imagen, texto y suscripción al newsletter. Aparece a
 * los 10 segundos o al bajar una pantalla, lo que pase primero. Cerrado, no
 * vuelve a salir en la misma visita.
 */
export function WelcomePopup({ imageUrl, title, text, buttonLabel, legalText }: WelcomePopupProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (readFlag("sessionStorage", DISMISSED_KEY) || readFlag("localStorage", SUBSCRIBED_KEY)) return;

    const open = () => {
      cleanup();
      if (ref.current && !ref.current.open) ref.current.showModal();
    };
    const onScroll = () => {
      if (window.scrollY >= window.innerHeight * OPEN_SCROLL_SCREENS) open();
    };
    const timer = window.setTimeout(open, OPEN_DELAY_MS);
    window.addEventListener("scroll", onScroll, { passive: true });
    function cleanup() {
      window.clearTimeout(timer);
      window.removeEventListener("scroll", onScroll);
    }
    return cleanup;
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby="popup-title"
      data-lenis-prevent
      onClose={() => writeFlag("sessionStorage", DISMISSED_KEY)}
      onClick={(e) => {
        if (e.target === e.currentTarget) e.currentTarget.close();
      }}
      className="m-auto max-h-[92svh] w-[min(92vw,860px)] overflow-y-auto rounded-3xl bg-paper p-0 text-ink backdrop:bg-ink/55"
    >
      <div className={imageUrl ? "grid sm:grid-cols-2" : "grid"}>
        {imageUrl && (
          <div className="relative h-48 bg-cream sm:h-auto sm:min-h-[460px]">
            <Image src={imageUrl} alt="" fill sizes="(max-width: 640px) 92vw, 430px" className="object-cover" />
          </div>
        )}
        <div className="flex flex-col justify-center gap-4 px-6 py-8 sm:px-10 sm:py-12">
          <h2 id="popup-title" className="display text-[clamp(28px,3.4vw,44px)] text-chocolate">
            {title}
          </h2>
          {text && <p className="text-[15px] leading-relaxed whitespace-pre-line text-stone-700">{text}</p>}
          <NewsletterForm
            idPrefix="popup"
            buttonLabel={buttonLabel}
            legalText={legalText}
            onSuccess={() => writeFlag("localStorage", SUBSCRIBED_KEY)}
          />
        </div>
      </div>
      <button
        type="button"
        onClick={() => ref.current?.close()}
        aria-label="Cerrar"
        className="glass-light pressable absolute top-3 right-3 inline-flex size-11 items-center justify-center rounded-full"
      >
        <X className="size-5" strokeWidth={1.8} />
      </button>
    </dialog>
  );
}
