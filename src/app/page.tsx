import PublicDemoLanding from "@/components/PublicDemoLanding";
import { isGeminiConfigured } from "@/lib/ai-extractor";
import { getGoogleOAuthConfig } from "@/lib/integrations/google";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { getAuthenticatedUser } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const configured = isSupabaseConfigured();
  const googleLiveReady = Boolean(getGoogleOAuthConfig());
  const geminiConfigured = isGeminiConfigured();

  let isSignedIn = false;
  let userEmail: string | null = null;

  if (configured) {
    try {
      const auth = await getAuthenticatedUser();
      if (auth.userId) {
        isSignedIn = true;
        userEmail = auth.email;
      }
    } catch {
      // Keep public landing page resilient if auth check fails
    }
  }

  return (
    <PublicDemoLanding
      isSignedIn={isSignedIn}
      userEmail={userEmail}
      geminiConfigured={geminiConfigured}
      googleLiveReady={googleLiveReady}
    />
  );
}
