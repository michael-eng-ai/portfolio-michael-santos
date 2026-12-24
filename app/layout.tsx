import type { Metadata, Viewport } from "next";

import { companyConfig } from "@/lib/company";
import { absoluteUrl } from "@/lib/seo";
import { siteConfig } from "@/lib/site";

export const metadata: Metadata = {
  metadataBase: new URL(siteConfig.url),
  title: companyConfig.title,
  description: companyConfig.description,
  applicationName: companyConfig.name,
  manifest: "/manifest.webmanifest",
  referrer: "origin-when-cross-origin",
  keywords: siteConfig.keywords,
  authors: [{ name: siteConfig.name, url: siteConfig.linkedinUrl }],
  creator: siteConfig.name,
  publisher: companyConfig.name,
  verification: process.env.GOOGLE_SITE_VERIFICATION
    ? {
        google: process.env.GOOGLE_SITE_VERIFICATION,
      }
    : undefined,
  formatDetection: {
    email: false,
    address: false,
    telephone: false,
  },
  alternates: {
    canonical: siteConfig.url,
  },
  icons: {
    icon: "/icon",
    apple: "/icon",
  },
  openGraph: {
    title: companyConfig.title,
    description: companyConfig.description,
    url: siteConfig.url,
    siteName: companyConfig.name,
    type: "website",
    images: [
      {
        url: absoluteUrl(siteConfig.defaultSocialImage),
        width: 1200,
        height: 630,
        alt: companyConfig.title,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    site: siteConfig.twitterHandle,
    creator: siteConfig.twitterHandle,
    title: companyConfig.title,
    description: companyConfig.description,
    images: [absoluteUrl(siteConfig.defaultSocialImage)],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#ffffff",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return children;
}
