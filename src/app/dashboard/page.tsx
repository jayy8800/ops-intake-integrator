import { redirect } from "next/navigation";
import IntakeWorkspace from "@/components/IntakeWorkspace";
import { isGeminiConfigured } from "@/lib/ai-extractor";
import { getGmailIntakeLabel, getGoogleOAuthConfig } from "@/lib/integrations/google";
import {
  ensureDefaultWorkspace,
  listWorkspaceRuns,
  type PersistedIntakeRun,
  type WorkspaceRecord,
} from "@/lib/persistence";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { getAuthenticatedUser } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const configured = isSupabaseConfigured();
  const googleLiveReady = Boolean(getGoogleOAuthConfig());
  const geminiConfigured = isGeminiConfigured();
  const gmailIntakeLabel = getGmailIntakeLabel();

  if (!configured) {
    return (
      <IntakeWorkspace
        supabaseConfigured={false}
        googleLiveReady={googleLiveReady}
        geminiConfigured={geminiConfigured}
        gmailIntakeLabel={gmailIntakeLabel}
        userEmail={null}
        workspace={null}
        initialRuns={[]}
      />
    );
  }

  const { supabase, userId, email } = await getAuthenticatedUser();
  if (!supabase || !userId) {
    redirect("/login");
  }

  let workspace: WorkspaceRecord | null = null;
  let runs: PersistedIntakeRun[] = [];

  try {
    workspace = await ensureDefaultWorkspace(supabase, userId, email);
    runs = await listWorkspaceRuns(supabase, workspace.id);
  } catch {
    // Render workspace cleanly even if migrations are still being applied
  }

  return (
    <IntakeWorkspace
      supabaseConfigured={true}
      googleLiveReady={googleLiveReady}
      geminiConfigured={geminiConfigured}
      gmailIntakeLabel={gmailIntakeLabel}
      userEmail={email}
      workspace={workspace}
      initialRuns={runs}
    />
  );
}
