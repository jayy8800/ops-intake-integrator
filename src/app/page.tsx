import { redirect } from "next/navigation";
import IntakeWorkspace from "@/components/IntakeWorkspace";
import { isGeminiConfigured } from "@/lib/ai-extractor";
import { getGoogleOAuthConfig } from "@/lib/integrations/google";
import {
  ensureDefaultWorkspace,
  listWorkspaceRuns,
  type PersistedIntakeRun,
  type WorkspaceRecord,
} from "@/lib/persistence";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { getAuthenticatedUser } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const configured = isSupabaseConfigured();
  const googleLiveReady = Boolean(getGoogleOAuthConfig());
  const geminiConfigured = isGeminiConfigured();

  if (!configured) {
    return (
      <IntakeWorkspace
        supabaseConfigured={false}
        googleLiveReady={googleLiveReady}
        geminiConfigured={geminiConfigured}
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
    // If migration SQL has not been run yet in Supabase SQL Editor, render workspace cleanly with empty runs
  }

  return (
    <IntakeWorkspace
      supabaseConfigured={true}
      googleLiveReady={googleLiveReady}
      geminiConfigured={geminiConfigured}
      userEmail={email}
      workspace={workspace}
      initialRuns={runs}
    />
  );
}
