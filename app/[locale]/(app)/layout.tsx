import { Suspense } from "react";
import { AppHeader, AppHeaderSkeleton } from "@/components/layout/app-header";
import { HeaderUser, HeaderUserSkeleton } from "@/components/layout/header-user";
import { AiChatGate } from "@/components/ai/ai-chat-gate";
import { OdooHealthNotice } from "@/components/layout/odoo-health-notice";

export default function AppLayout({ children }: LayoutProps<"/[locale]">) {
  return (
    <div className="flex min-h-dvh flex-col">
      <Suspense fallback={<AppHeaderSkeleton />}>
        <AppHeader
          userSlot={
            <Suspense fallback={<HeaderUserSkeleton />}>
              <HeaderUser />
            </Suspense>
          }
        />
      </Suspense>
      <main id="main" className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 md:px-6 lg:px-8">
        {/* Odoo down: the pages keep their last copies; a bar says when the data was last updated. */}
        <Suspense fallback={null}>
          <OdooHealthNotice />
        </Suspense>
        {children}
      </main>
      {/* AI mode accounts: the AI chat on every page, answering about the page (ns-main-dashboard's AI, same chats). */}
      <Suspense fallback={null}>
        <AiChatGate />
      </Suspense>
    </div>
  );
}
