import type { AuthError } from "@supabase/supabase-js";

/** Why Supabase refused a new password, in the codes the web page and the Android app show a message for. */
export type PasswordRefusal = "weak" | "pwned" | "same" | "error";

export function passwordRefusal(error: AuthError): PasswordRefusal {
  if (error.code === "same_password") return "same";
  if (error.code === "weak_password") {
    const reasons = (error as AuthError & { reasons?: string[] }).reasons ?? [];
    return reasons.includes("pwned") && !reasons.includes("characters") && !reasons.includes("length") ? "pwned" : "weak";
  }
  return "error";
}
