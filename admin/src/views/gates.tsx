import { type FormEvent, type ReactNode, useState } from "react";
import PixelCard from "@/components/bits/PixelCard";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/text-field";
import { request, setAccess } from "@/lib/api";

// The link in the email lands back here with ?error=... when it is expired or already used.
const url = new URL(location.href), badLink = url.searchParams.has("error");
if (badLink) {
  url.searchParams.delete("error");
  history.replaceState(null, "", url);
}

function Gate({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center p-4">
      <div className="w-full max-w-sm">
        <PixelCard trigger="always" theme="dark" colors={["#3a3a3a", "#5c5c5c", "#8a8a8a"]} gap={9} speed={18} pixelSize={2} opacity={0.75} glow={0} spotlight={0} noFocus clickPulse={false} radius={20}
          style={{ width: "100%", height: "auto", aspectRatio: "auto", background: "var(--card)", borderColor: "var(--line)" }}>
          <div className="relative w-full p-6 sm:p-8">
            <div className="rounded-2xl bg-card/90 p-5">
              <img src={`${import.meta.env.BASE_URL}crown.svg`} alt="" className="size-10" />
              <h1 className="mt-3 text-2xl font-bold">{title}</h1>
              {children}
            </div>
          </div>
        </PixelCard>
      </div>
    </main>
  );
}

export function SignIn() {
  const [email, setEmail] = useState(""), [busy, setBusy] = useState(false), [msg, setMsg] = useState(badLink ? "That link has expired or was already used. Request a new one." : "");
  async function send(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg("");
    // Relative, so the link lands on the host that just set the cookie (preview links use the branch URL).
    const back = location.pathname, r = await request("/auth/sign-in/magic-link", { email: email.trim(), callbackURL: back, errorCallbackURL: back });
    setBusy(false);
    setMsg(r.status === 200 ? "Sent. If that address has access, the link is in its inbox." : r.status === 429 ? "Too many tries. Wait a minute and try again." : "Could not send the link. Try again.");
  }
  return (
    <Gate title="Sign in">
      <form onSubmit={send} className="mt-4 flex flex-col gap-3">
        <TextField label="Email" type="email" name="email" required autoComplete="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
        <Button type="submit" loading={busy}>Email me a link</Button>
        <p role="status" className="min-h-5 text-[13px] text-muted">{msg}</p>
      </form>
    </Gate>
  );
}

export function Denied() {
  return (
    <Gate title="No admin access">
      <p className="mt-2 mb-4 text-muted">You are signed in, but this email is not in <code>ADMIN_EMAILS</code> on the API.</p>
      <Button onClick={() => void request("/auth/sign-out", {}).then(() => setAccess("signed-out"))}>Sign out</Button>
    </Gate>
  );
}
