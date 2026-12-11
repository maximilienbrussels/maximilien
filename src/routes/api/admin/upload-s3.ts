import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const MAX_BYTES = 10 * 1024 * 1024;
const metaSchema = z.object({
  fileName: z.string().min(1).max(200),
  fileType: z.enum(["image/png", "image/jpeg", "image/webp"]),
});

/**
 * Uploadt via de server: rechten worden op het moment van opslaan gecontroleerd,
 * er gaat nooit een herbruikbare ondertekende link naar de browser.
 */
export const Route = createFileRoute("/api/admin/upload-s3")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { guardApiRouteAny } = await import("@/lib/route-permission.server");
        const { UPLOAD_PERMISSIONS } = await import("@/lib/permission-core.server");
        const guard = await guardApiRouteAny(request, UPLOAD_PERMISSIONS);
        if ("response" in guard) return guard.response;

        const form = await request.formData().catch(() => null);
        const file = form?.get("file");
        if (!(file instanceof File)) return Response.json({ error: "Ongeldige aanvraag." }, { status: 400 });
        const parsed = metaSchema.safeParse({ fileName: file.name, fileType: file.type });
        if (!parsed.success || file.size === 0 || file.size > MAX_BYTES) {
          return Response.json({ error: "Ongeldige aanvraag." }, { status: 400 });
        }

        try {
          const { putObject, safeUploadKey } = await import("@/lib/s3.server");
          const fileKey = safeUploadKey("co-pilot", parsed.data.fileName);
          const publicUrl = await putObject({
            fileKey,
            body: new Uint8Array(await file.arrayBuffer()),
            contentType: parsed.data.fileType,
          });
          return Response.json({ fileKey, publicUrl });
        } catch (e) {
          console.error("[upload-s3]", e);
          return Response.json({ error: "Opladen mislukt." }, { status: 500 });
        }
      },
    },
  },
});
