import { Suspense } from "react";
import { Cloud, LockKeyhole, UserCheck } from "lucide-react";
import { LoginForm } from "@/components/auth/login-form";
import { LoginTrust } from "@/components/auth/login-trust";
import { Wordmark } from "@/components/common/wordmark";
import { headers } from "next/headers";
import { FALLBACK_COUNTRY, isCountry } from "@/lib/phone/countries";

const FACTS = [
  { icon: Cloud, text: "Files live in a private channel on your own Telegram account." },
  { icon: LockKeyhole, text: "The Locked Folder encrypts documents on your device. Only you hold the key." },
  { icon: UserCheck, text: "Invite-only. Sign in with your Telegram number, no new password." },
];

// Vercel tells us the visitor's country, so the phone field starts with the right code.
async function LoginFormForVisitor() {
  const geo = (await headers()).get("x-vercel-ip-country");
  return <LoginForm defaultCountry={isCountry(geo) ? geo.toUpperCase() : FALLBACK_COUNTRY} />;
}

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
      <section className="flex flex-col items-center gap-8 px-6 pb-12 md:justify-center md:p-14">
        <Suspense>
          <LoginFormForVisitor />
        </Suspense>
        <LoginTrust />
      </section>
    </main>
  );
}
