import type { Metadata } from "next";

import "@/app/globals.css";
import { companyConfig } from "@/lib/company";

const title = "Page not found";
const description = "The requested content does not exist or is no longer available.";

export const metadata: Metadata = {
  title,
  description,
  robots: { index: false, follow: false },
  // Replace the root layout canonical, which otherwise points every 404 at the homepage.
  alternates: { canonical: "./" },
  openGraph: {
    title,
    description,
    // `./` resolves to the requested path, not https://michael.business.
    url: "./",
    siteName: companyConfig.name,
    type: "website",
    // Own `images` so the root opengraph-image profile card is not attached.
    images: [],
  },
  twitter: {
    card: "summary",
    title,
    description,
    images: [],
  },
};

export default function NotFound() {
  return (
    <html lang="en">
      <body className="bg-white text-gray-900 antialiased">
        <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center px-6 py-24">
          <p className="text-sm font-bold uppercase tracking-[0.3em] text-[var(--primary-strong)]">404</p>
          <h1 className="mt-3 text-4xl font-extrabold tracking-tight">Page not found · Página não encontrada</h1>
          <p className="mt-4 text-lg text-gray-600">
            The requested content does not exist or is no longer available.
            <br />
            O conteúdo pedido não existe ou não está mais disponível.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a href="/en" className="brand-button-primary rounded-full px-6 py-3 text-sm font-bold">
              Home (English)
            </a>
            <a href="/pt" className="brand-button-secondary rounded-full px-6 py-3 text-sm font-bold">
              Início (Português)
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
