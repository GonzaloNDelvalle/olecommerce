import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { InstagramIcon } from "@/components/layout/SocialIcons";
import { buttonVariants } from "@/components/ui/button";
import { getStoreSettings } from "@/modules/settings/store-settings";

/**
 * Página que ve el público mientras la tienda está cerrada (modo Próximamente).
 * El proxy la muestra en cualquier dirección de la tienda sin cambiar la URL.
 * No se indexa, para que Google no guarde la tienda a medio armar.
 */
export const metadata: Metadata = {
  title: "Próximamente",
  description: "OL. Indumenti abre muy pronto. Seguinos en Instagram para enterarte primero.",
  robots: { index: false, follow: false },
};

export default async function ComingSoonPage() {
  const settings = await getStoreSettings();

  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-6 bg-paper px-6 py-16 text-center text-ink">
      <Image src="/logo.png" alt="OL. Indumenti" width={688} height={354} priority className="h-16 w-auto sm:h-20" />

      <div className="space-y-3">
        <p className="eyebrow text-chocolate">Muy pronto</p>
        <h1 className="display text-[clamp(36px,5vw,64px)] text-ink">Próximamente</h1>
        <p className="mx-auto max-w-md text-base leading-relaxed text-stone-700">
          Estamos preparando la tienda online. Mientras tanto, seguinos para enterarte primero cuando abramos.
        </p>
      </div>

      {settings.instagramUrl && (
        <a
          href={settings.instagramUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={buttonVariants({ size: "lg" })}
        >
          <InstagramIcon className="h-5 w-5" />
          Seguinos en Instagram
        </a>
      )}

      <Link
        href="/login"
        className="mt-6 inline-flex min-h-11 items-center text-xs text-stone-500 underline-offset-4 hover:text-ink hover:underline"
      >
        Acceso para la tienda
      </Link>
    </main>
  );
}
