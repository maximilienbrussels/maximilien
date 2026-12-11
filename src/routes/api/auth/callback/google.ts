import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/api/auth/callback/google")({ server: { handlers: {
  GET: async ({ request }) => {
    const flow = await import("@/lib/social-oauth-flow.server");
    const checked = flow.verifyCallback(request, "google");
    if (checked instanceof Response) return checked;
    try {
      const { exchangeCodeForProfile, upsertGoogleUser } = await import("@/lib/google-oauth.server");
      const profile = await exchangeCodeForProfile(checked.code, request);
      if (checked.link) return flow.completeIdentityLink(request, "google", { ...profile, picture: profile.picture }, checked.next);
      const result = await upsertGoogleUser(profile);
      return flow.issueSessionRedirect(request, result.user, result.role, checked.next);
    } catch (error) { return flow.oauthFailure(request, "google-mislukt", "google", error); }
  },
} } });
