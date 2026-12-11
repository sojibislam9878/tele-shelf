import { Wordmark } from "@/components/common/wordmark";
import { PendingView } from "@/components/auth/pending-view";

export const metadata = { title: "Account access · Tele-Shelf" };

export default async function PendingPage({ searchParams }: { searchParams: Promise<{ invite?: string | string[] }> }) {
  // An invite link opened while already waiting lands here as /pending?invite=…
  const { invite } = await searchParams;
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-10 px-6 py-12">
      <Wordmark size="lg" />
      <PendingView invite={typeof invite === "string" ? invite.trim().slice(0, 64) : ""} />
    </main>
  );
}
