import { createSocialOgImage } from "@/components/seo/SocialOgImage";

export const alt =
  "Proxima Smart Solutions (PSS) — All-In-One Courier & Cargo Management SaaS";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return createSocialOgImage();
}
