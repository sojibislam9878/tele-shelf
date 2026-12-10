import { Code2, FolderLock, HardDrive, MonitorSmartphone, ShieldCheck } from "lucide-react";

const REPO_URL = "https://github.com/sojibislam9878/tele-shelf";

// Plain statements of what signing in does. Each one must stay true to the code.
const POINTS = [
  {
    icon: MonitorSmartphone,
    title: "Works like adding a device",
    body: "Signing in adds “Tele-Shelf Web” to your Telegram devices, the same way Telegram Web or Desktop does.",
  },
  {
    icon: ShieldCheck,
    title: "You can end it any time",
    body: "Open Telegram → Settings → Devices and end the Tele-Shelf session. Access stops immediately.",
  },
  {
    icon: HardDrive,
    title: "Your login stays in this browser",
    body: "Our server checks it once to confirm who you are, then drops it. It's never saved or logged. Your 2-step password never reaches our server.",
  },
  {
    icon: FolderLock,
    title: "Only its own channel",
    body: "Files go to a private “Tele-Shelf Storage” channel in your account. Tele-Shelf doesn't read your messages or contacts.",
  },
];

/** "Is this safe?": shown under the login form. */
export function LoginTrust() {
  return (
    <section aria-labelledby="trust-title" className="w-full max-w-sm rounded-2xl border bg-card/40 p-5">
      <h3 id="trust-title" className="text-sm font-semibold">
        Is it safe to sign in here?
      </h3>
      <ul className="mt-3 space-y-3">
        {POINTS.map(({ icon: Icon, title, body }) => (
          <li key={title} className="flex gap-3 text-sm">
            <Icon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
            <div>
              <p className="font-medium">{title}</p>
              <p className="text-muted-foreground">{body}</p>
            </div>
          </li>
        ))}
        <li className="flex gap-3 text-sm">
          <Code2 className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
          <div>
            <p className="font-medium">Open source</p>
            <p className="text-muted-foreground">
              Check exactly what it does:{" "}
              <a href={REPO_URL} target="_blank" rel="noreferrer" className="font-medium text-primary transition-colors hover:text-primary/80">
                the code on GitHub
              </a>
              .
            </p>
          </div>
        </li>
      </ul>
    </section>
  );
}
