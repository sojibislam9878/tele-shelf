import { Wordmark } from "@/components/common/wordmark";
import { PendingView } from "@/components/auth/pending-view";

export const metadata = { title: "Waiting for verification · Tele-Shelf" };

export default function PendingPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-10 px-6 py-12">
      <Wordmark size="lg" />
      <PendingView />
    </main>
  );
}
