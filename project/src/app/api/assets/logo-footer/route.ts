import * as fs from "fs";
import * as path from "path";
import { prisma } from "@/lib/prisma";
import { createHandler, ok } from "@/lib/api/handler";
import { getSession } from "@/lib/core/auth";
import { resolvePublicLogoPath, safeRemoteLogoUrl } from "@/lib/logoUrl";

function readImageDataUri(filePath: string): string {
  try {
    const base64 = fs.readFileSync(filePath).toString("base64");
    const ext = path.extname(filePath).toLowerCase();
    const mime = ext === ".svg" ? "image/svg+xml" : ext === ".jpg" || ext === ".jpeg" ? "image/jpeg" : "image/png";
    return `data:${mime};base64,${base64}`;
  } catch (error) {
    console.error(`Error reading asset ${filePath}:`, error);
    return "";
  }
}

export const GET = createHandler({ auth: "none" }, async ({ req }) => {
  try {
    let logoBase64 = "";
    let logoPath = path.join(process.cwd(), "public", "logo_final.png");

    const session = await getSession(req);
    if (session) {
      const org = await prisma.organization.findUnique({
        where: { id: session.organizationId },
        select: { logoUrl: true },
      });
      if (org?.logoUrl) {
        const remoteUrl = safeRemoteLogoUrl(org.logoUrl);
        if (remoteUrl) {
          try {
            const res = await fetch(remoteUrl, { redirect: "error" });
            const contentType = res.headers.get("content-type") || "";
            if (res.ok && contentType.startsWith("image/")) {
              logoBase64 = `data:${contentType};base64,${Buffer.from(await res.arrayBuffer()).toString("base64")}`;
            }
          } catch (err) {
            console.error("Error fetching remote logo:", err);
          }
        } else {
          const containedPath = resolvePublicLogoPath(org.logoUrl);
          if (containedPath && fs.existsSync(containedPath)) logoPath = containedPath;
        }
      }
    }

    if (!logoBase64) logoBase64 = readImageDataUri(logoPath);
    const footerBase64 = readImageDataUri(path.join(process.cwd(), "public", "footer.png"));
    return ok({ logo: logoBase64, footer: footerBase64 });
  } catch (error) {
    console.error("Error getting assets:", error);
    return ok({ error: "Failed to get assets", logo: "", footer: "" }, 500);
  }
});
