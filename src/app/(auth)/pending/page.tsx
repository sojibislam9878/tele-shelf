import { Suspense } from "react";
import { Wordmark } from "@/components/common/wordmark";
import { PendingView } from "@/components/auth/pending-view";

export const metadata = { title: "Account access · Tele-Shelf" };

type Search = Promise<{ invite?: string | string[] }>;

// An invite link opened while already waiting lands here as /pending?invite=…
async function PendingWithInvite({ searchParams }: { searchParams: Search }) {
  const { invite } = await searchParams;
  return <PendingView invite={typeof invite === "string" ? invite.trim().slice(0, 64) : ""} />;
}

export default function PendingPage({ searchParams }: { searchParams: Search }) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-10 px-6 py-12">
      <Wordmark size="lg" />
      <Suspense>
        <PendingWithInvite searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
