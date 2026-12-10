import { Suspense } from "react";
import { Cloud, LockKeyhole, UserCheck } from "lucide-react";
import { LoginForm } from "@/components/auth/login-form";
import { Wordmark } from "@/components/common/wordmark";
import { telegramLoginConfigured } from "@/lib/auth/telegram-oidc";

const FACTS = [
  { icon: Cloud, text: "Files live in a private channel on your own Telegram account." },
  { icon: LockKeyhole, text: "The Locked Folder encrypts documents on your device. Only you hold the key." },
  { icon: UserCheck, text: "Invite-only. Sign in with Telegram, no new password." },
];

export default function LoginPage() {
  return (
    <main className="grid min-h-screen grid-rows-[auto_1fr] md:grid-cols-[1fr_minmax(26rem,32rem)] md:grid-rows-1">
      <section className="flex flex-col gap-8 px-6 pt-10 pb-8 md:justify-between md:gap-10 md:bg-accent/60 md:p-14">
        <Wordmark size="lg" />
        <div className="max-w-md space-y-6">
          <h1 className="text-3xl leading-tight font-semibold tracking-[-0.02em] md:text-5xl md:leading-[1.05]">
            Your photos and files, kept in your own Telegram.
          </h1>
          <ul className="hidden space-y-3 md:block">
            {FACTS.map(({ icon: Icon, text }) => (
              <li key={text} className="flex gap-3 text-[0.95rem] text-muted-foreground">
                <Icon className="mt-0.5 size-5 shrink-0 text-primary" />
                {text}
              </li>
            ))}
          </ul>
        </div>
        <p className="hidden text-sm text-muted-foreground md:block">Tele-Shelf is not affiliated with Telegram.</p>
      </section>
      <section className="flex items-start justify-center px-6 pb-12 md:items-center md:p-14">
        <Suspense>
          <LoginForm telegramLogin={telegramLoginConfigured()} />
        </Suspense>
      </section>
    </main>
  );
}
