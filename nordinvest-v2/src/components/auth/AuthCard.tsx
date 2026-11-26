"use client";

import Link from "next/link";
import { Wordmark } from "@/components/landing/GlassNav";
import { useRouter } from "next/navigation";
import { pendingDest } from "@/lib/checkout-intent";
import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { PhoneInput } from "@/components/ui/PhoneInput";

/** ?next=/app/... from the app's gate: same-site paths only. */
function safeNext(): string | null {
  if (typeof window === "undefined") return null;
  const n = new URLSearchParams(window.location.search).get("next");
  return n && n.startsWith("/") && !n.startsWith("//") ? n : null;
}

/** "Glemt adgangskode?": a one-time sign-in link by e-mail (members only; never says if an address exists). */
function LoginLink() {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="mt-4 min-h-[44px] w-full text-center text-sm font-semibold text-[#0F1311] underline-offset-2 hover:underline">Glemt adgangskode? Få et login-link på mail</button>;
  if (state === "sent") return <p role="status" className="mt-4 rounded-2xl bg-white/90 px-3 py-2.5 text-center text-sm text-emerald-800">Har du en konto med adgang, får du et login-link om lidt. Tjek også spam.</p>;
  return (
    <form className="ni-form-card mt-4 space-y-2 rounded-2xl p-3" onSubmit={async (e) => {
      e.preventDefault();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) return;
      setState("sending");
      await fetch("/api/auth/link", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: email.trim() }) }).catch(() => null);
      setState("sent");
    }}>
      <label htmlFor="ll-mail" className="text-sm font-medium text-slate-700">Din e-mail</label>
      <input id="ll-mail" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className="h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-[16px]" />
      <button type="submit" disabled={state === "sending"} className="h-11 w-full rounded-lg bg-slate-900 text-sm font-semibold text-white disabled:opacity-60">{state === "sending" ? "Sender" : "Send login-link"}</button>
    </form>
  );
}

function LinkedInIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M20.45 20.45h-3.56v-5.57c0-1.33-.02-3.04-1.85-3.04-1.85 0-2.13 1.45-2.13 2.94v5.67H9.35V9h3.42v1.56h.05c.48-.9 1.64-1.85 3.37-1.85 3.6 0 4.27 2.37 4.27 5.45v6.29zM5.34 7.43a2.07 2.07 0 1 1 0-4.14 2.07 2.07 0 0 1 0 4.14zM7.12 20.45H3.55V9h3.57v11.45zM22.22 0H1.77C.79 0 0 .77 0 1.73v20.54C0 23.23.79 24 1.77 24h20.45c.98 0 1.78-.77 1.78-1.73V1.73C24 .77 23.2 0 22.22 0z" />
    </svg>
  );
}
function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.8z" />
      <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24z" />
      <path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.3a12 12 0 0 0 0 10.8l4-3.1z" />
      <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 12 0 12 12 0 0 0 1.3 6.6l4 3.1C6.2 6.9 8.9 4.8 12 4.8z" />
    </svg>
  );
}

function Input(props: React.InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  const { label, ...rest } = props;
  return (
    <label className="block text-left">
      <span className="text-sm font-medium text-slate-600">{label}</span>
      <input
        {...rest}
        className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-slate-900 outline-none placeholder:text-slate-400 focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
      />
    </label>
  );
}

export function AuthCard({ mode }: { mode: "login" | "signup" }) {
  const isSignup = mode === "signup";
  const [linkExpired, setLinkExpired] = useState(false);
  useEffect(() => { setLinkExpired(new URLSearchParams(window.location.search).get("fejl") === "link"); }, []);
  const router = useRouter();
  const supabase = createClient();

  const [showEmail, setShowEmail] = useState(false);
  const [loading, setLoading] = useState<null | "linkedin" | "google" | "email">(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [hint, setHint] = useState<null | "login" | "signup">(null);

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const redirectTo =
    typeof window !== "undefined" ? `${window.location.origin}/auth/callback` : undefined;

  const oauth = async (provider: "linkedin_oidc" | "google") => {
    if (!supabase) return setError("Login er ikke aktiveret endnu.");
    setError(null);
    setLoading(provider === "linkedin_oidc" ? "linkedin" : "google");
    const { error } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo } });
    if (error) {
      setError(error.message);
      setLoading(null);
    }
  };

  const submitEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return setError("Login er ikke aktiveret endnu.");
    setError(null);
    setNotice(null);
    setHint(null);
    setLoading("email");
    if (isSignup) {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { full_name: name, ...(phone.trim() ? { phone } : {}) }, emailRedirectTo: redirectTo },
      });
      const alreadyExists =
        /already|registered|exists/i.test(error?.message ?? "") ||
        // Supabase returns a user with no identities when the email is taken.
        (!error && data.user && (data.user.identities?.length ?? 0) === 0);
      if (alreadyExists) {
        setError("Der findes allerede en konto med denne email.");
        setHint("login");
      } else if (error) {
        setError(error.message);
      } else if (data.session) {
        // Autoconfirm is on → the user is signed in immediately.
        router.push(pendingDest() ?? "/app");
      } else {
        setNotice("Tjek din mail for at bekræfte din konto, så er du klar.");
      }
    } else {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        setError("Forkert email eller adgangskode.");
        setHint("signup");
      } else {
        router.push(pendingDest() ?? safeNext() ?? "/app");
      }
    }
    setLoading(null);
  };

  return (
    <div className="min-h-[100dvh] bg-white p-2 sm:p-3">
    <div className="ni-grain relative isolate flex min-h-[calc(100dvh-16px)] items-center justify-center overflow-hidden rounded-[28px] bg-[#2C9460] px-5 py-16 sm:min-h-[calc(100dvh-24px)] sm:rounded-[32px]">
      <div className="w-full max-w-md">
        <div className="mb-8 flex justify-center">
          <Link href="/" aria-label="NordInvest, forside" className="rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F1311]">
            <Wordmark className="text-[26px]" />
          </Link>
        </div>

        <div className="ni-form-card rounded-[28px] p-8">
          <h1 className="text-center font-[family-name:var(--font-display)] text-[28px] font-bold tracking-[-0.03em] text-[#0F1311]">
            {isSignup ? "Opret din gratis konto" : "Log ind på NordInvest"}
          </h1>
          <p className="mt-2 text-center text-sm text-slate-500">
            {isSignup ? "3 gratis analyser om måneden — intet kreditkort." : "Velkommen tilbage."}
          </p>

          {!isSignup && linkExpired && !error && (
            <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-center text-sm text-amber-900">Linket er udløbet eller allerede brugt. Log ind herunder, eller få et nyt login-link.</div>
          )}
          {error && (
            <div className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-center text-sm text-rose-700">
              {error}
              {hint === "signup" && (
                <>
                  {" "}Ingen konto?{" "}
                  <Link href="/adgang" className="font-semibold underline hover:text-rose-900">
                    Anmod om adgang
                  </Link>.
                </>
              )}
              {hint === "login" && (
                <>
                  {" "}
                  <Link href="/auth/login" className="font-semibold underline hover:text-rose-900">
                    Log ind i stedet
                  </Link>.
                </>
              )}
            </div>
          )}
          {notice && (
            <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-center text-sm text-emerald-800">
              {notice}
            </div>
          )}

          <div className="mt-6 space-y-3">
            <button
              onClick={() => oauth("linkedin_oidc")}
              disabled={!!loading}
              className="flex w-full items-center justify-center gap-3 rounded-full bg-[#0A66C2] px-4 py-3 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-60"
            >
              {loading === "linkedin" ? <Loader2 size={18} className="animate-spin" /> : <LinkedInIcon />}
              Fortsæt med LinkedIn
            </button>
            <button
              onClick={() => oauth("google")}
              disabled={!!loading}
              className="flex w-full items-center justify-center gap-3 rounded-full border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-900 transition-colors hover:bg-slate-50 disabled:opacity-60"
            >
              {loading === "google" ? <Loader2 size={18} className="animate-spin" /> : <GoogleIcon />}
              Fortsæt med Google
            </button>
          </div>

          <div className="my-6 flex items-center gap-3">
            <div className="h-px flex-1 bg-slate-200" />
            <span className="text-xs text-slate-400">eller</span>
            <div className="h-px flex-1 bg-slate-200" />
          </div>

          {!showEmail ? (
            <button
              onClick={() => setShowEmail(true)}
              className="w-full rounded-full border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
            >
              Fortsæt med email
            </button>
          ) : (
            <form onSubmit={submitEmail} className="space-y-3">
              {isSignup && (
                <>
                  <Input label="Fulde navn" value={name} onChange={(e) => setName(e.target.value)} required autoComplete="name" placeholder="Fornavn Efternavn" />
                  <label className="block text-left">
                    <span className="text-sm font-medium text-slate-600">Telefonnummer (valgfrit)</span>
                    <div className="mt-1">
                      <PhoneInput value={phone} onChange={setPhone} />
                    </div>
                  </label>
                </>
              )}
              <Input label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" placeholder="dig@email.dk" />
              <Input label="Adgangskode" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete={isSignup ? "new-password" : "current-password"} minLength={8} placeholder="Mindst 8 tegn" />
              <button
                type="submit"
                disabled={!!loading}
                className="flex w-full items-center justify-center gap-2 rounded-full bg-[#0F1311] px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#232826] disabled:opacity-60"
              >
                {loading === "email" && <Loader2 size={18} className="animate-spin" />}
                {isSignup ? "Opret konto" : "Log ind"}
              </button>
            </form>
          )}

          <p className="mt-6 text-center text-xs text-slate-500">
            Ved at fortsætte accepterer du vores{" "}
            <Link href="/juridisk/vilkaar" className="underline hover:text-slate-600">vilkår</Link> og{" "}
            <Link href="/juridisk/privatlivspolitik" className="underline hover:text-slate-600">privatlivspolitik</Link>.
          </p>
        </div>

        {!isSignup && <LoginLink />}
        <p className="mt-4 text-center text-sm text-[#0F1311]">
          {isSignup ? (
            <>Har du allerede en konto? <Link href="/auth/login" className="font-semibold underline underline-offset-2">Log ind</Link></>
          ) : (
            <>Ny hos NordInvest? <Link href="/adgang" className="font-semibold underline underline-offset-2">Anmod om adgang</Link></>
          )}
        </p>
      </div>
    </div>
    </div>
  );
}
