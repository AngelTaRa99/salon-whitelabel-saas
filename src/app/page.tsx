import Link from "next/link";
import { MessageCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { contactWhatsAppLink } from "@/lib/platform/contact";

export default function PlatformHomePage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 p-6 text-center">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold">Plataforma de reservas para salones y barberías</h1>
        <p className="text-muted-foreground">
          Visita el subdominio de tu salón para reservar una cita.
        </p>
      </div>
      <div className="flex w-full max-w-sm flex-col gap-3 sm:max-w-none sm:flex-row sm:justify-center">
        <Button asChild size="lg">
          <Link href="/s/salon-demo">Ver demo</Link>
        </Button>
        <Button asChild size="lg" variant="outline">
          <a href={contactWhatsAppLink()} target="_blank" rel="noopener noreferrer">
            <MessageCircle aria-hidden />
            Contrátala para tu negocio
          </a>
        </Button>
      </div>
    </main>
  );
}
