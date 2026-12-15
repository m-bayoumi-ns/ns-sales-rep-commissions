import { connection } from "next/server";
import { getCurrentUser } from "@/lib/auth/dal";
import { canUseAi } from "@/lib/ai/jobs";
import { PageAiChat } from "./page-ai-chat";

/** The AI chat's button on every page, for the accounts with AI mode only (nothing for everyone else). */
export async function AiChatGate({ hiddenOn }: { hiddenOn?: string[] }) {
  await connection();
  const user = await getCurrentUser();
  return user && canUseAi(user) ? <PageAiChat hiddenOn={hiddenOn} /> : null;
}
