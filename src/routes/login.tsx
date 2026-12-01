import { useEffect, useRef, useState, type FormEvent } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { OneRunLogo } from "@/components/brand/OneRunLogo";
import { GoogleSignIn } from "@/components/account/GoogleSignIn";
import { Turnstile, type TurnstileHandle } from "@/components/account/Turnstile";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useSession } from "@/lib/auth";

type Search = { redirect?: string; mode?: "signup" };

/** Supabase auth errors people commonly hit, in Thai. */
function authMessage(message: string): string {
  if (message === "Invalid login credentials") return "อีเมลหรือรหัสผ่านไม่ถูกต้อง";
  if (/captcha/i.test(message))
    return "ยืนยันว่าไม่ใช่บอทไม่สำเร็จ กรุณารอให้กล่องตรวจสอบด้านล่างผ่าน แล้วลองใหม่";
  if (/rate limit|too many/i.test(message))
    return "มีการขอหลายครั้งเกินไป กรุณารอสักครู่แล้วลองใหม่";
  if (/already registered|already been registered/i.test(message))
    return "อีเมลนี้สมัครไว้แล้ว กรุณาเข้าสู่ระบบ";
  if (/password should be|weak password/i.test(message))
    return "รหัสผ่านนี้ไม่ปลอดภัยพอ กรุณาตั้งรหัสที่เดายากกว่านี้";
  return message;
}

export const Route = createFileRoute("/login")({
  validateSearch: (search: Record<string, unknown>): Search => ({
    // Only same-site paths, never an open redirect ("//x" and "/\x" both
    // lead to another site in browsers).
    ...(typeof search["redirect"] === "string" && /^\/(?![/\\])/.test(search["redirect"])
      ? { redirect: search["redirect"] }
      : {}),
    ...(search["mode"] === "signup" ? { mode: "signup" as const } : {}),
  }),
  head: () => ({ meta: [{ title: "เข้าสู่ระบบ — OneRunAI" }] }),
  component: LoginPage,
});

function LoginPage() {
  const { redirect, mode } = Route.useSearch();
  const navigate = useNavigate();
  const { session, ready } = useSession();
  const [tab, setTab] = useState<"signin" | "signup" | "forgot">(
    mode === "signup" ? "signup" : "signin",
  );
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const target = redirect ?? "/app";
  // A target with its own query (the Claude connection page) needs a full load.
  const goToTarget = async () => {
    if (target.includes("?")) window.location.href = target;
    else await navigate({ to: target });
  };

  useEffect(() => {
    if (ready && session) window.location.href = target;
  }, [ready, session, target]);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setNotice(null);
    try {
      await action();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "เกิดข้อผิดพลาด");
    } finally {
      setBusy(false);
    }
  };

  // Anti-bot check; each auth request uses a fresh token.
  const turnstileRef = useRef<TurnstileHandle>(null);
  const captcha = async (): Promise<{ captchaToken?: string }> => {
    const token = await turnstileRef.current?.token();
    return token ? { captchaToken: token } : {};
  };

  const signIn = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password,
        options: { ...(await captcha()) },
      });
      if (error && /not confirmed/i.test(error.message)) {
        // Signed up but never clicked the link: send it again.
        await supabase.auth.resend({
          type: "signup",
          email,
          options: {
            emailRedirectTo: `${window.location.origin}${target}`,
            ...(await captcha()),
          },
        });
        throw new Error(
          "อีเมลนี้ยังไม่ได้ยืนยัน เราส่งลิงก์ยืนยันให้ใหม่แล้ว กรุณาเช็คอีเมล (รวมถึงโฟลเดอร์สแปม)",
        );
      }
      if (error) throw new Error(authMessage(error.message));
      await goToTarget();
    });
  };

  const signUp = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      if (password.length < 8) throw new Error("รหัสผ่านต้องมีอย่างน้อย 8 ตัวอักษร");
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: `${window.location.origin}${target}`,
          ...(await captcha()),
        },
      });
      if (error) throw new Error(authMessage(error.message));
      if (data.session) await goToTarget();
      else
        setNotice(
          "เราส่งลิงก์ยืนยันไปที่อีเมลของคุณแล้ว กดลิงก์ในอีเมลเพื่อเริ่มทดลองใช้ฟรี 5 วัน",
        );
    });
  };

  // Google: Supabase sends the person to Google and back to `target`, signed in
  // (a new account gets the free trial from the same database trigger as email).
  const google = () =>
    void run(async () => {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}${target}`,
          queryParams: { prompt: "select_account" },
        },
      });
      if (error) {
        throw new Error(
          /provider is not enabled|unsupported provider/i.test(error.message)
            ? "ยังเข้าสู่ระบบด้วย Google ไม่ได้ในตอนนี้ กรุณาใช้อีเมลไปก่อน"
            : authMessage(error.message),
        );
      }
    });

  const redirectButton = (
    <Button
      type="button"
      variant="outline"
      className="h-11 w-full gap-2 text-sm font-semibold"
      disabled={busy}
      onClick={google}
    >
      <svg viewBox="0 0 48 48" aria-hidden className="h-5 w-5">
        <path
          fill="#FFC107"
          d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.6-.4-3.9z"
        />
        <path
          fill="#FF3D00"
          d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"
        />
        <path
          fill="#4CAF50"
          d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"
        />
        <path
          fill="#1976D2"
          d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z"
        />
      </svg>
      ดำเนินการต่อด้วย Google
    </Button>
  );

  // Google's own button on our page ("continue to onerunai.com"); the
  // redirect button above shows while it loads and if it cannot.
  const googleButton = (
    <>
      <GoogleSignIn
        fallback={redirectButton}
        text={tab === "signup" ? "signup_with" : "continue_with"}
        oneTap={tab === "signin"}
        onSignedIn={goToTarget}
        onError={(message) => toast.error(authMessage(message))}
      />
      <div className="flex items-center gap-3 text-xs text-muted-foreground">
        <span className="h-px flex-1 bg-border" />
        หรือใช้อีเมล
        <span className="h-px flex-1 bg-border" />
      </div>
    </>
  );

  const forgot = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/reset-password`,
        ...(await captcha()),
      });
      if (error) throw new Error(authMessage(error.message));
      setNotice("ถ้าอีเมลนี้มีบัญชีอยู่ เราได้ส่งลิงก์ตั้งรหัสผ่านใหม่ไปให้แล้ว");
    });
  };

  const emailField = (
    <div className="space-y-2">
      <Label htmlFor="email">อีเมล</Label>
      <Input
        id="email"
        type="email"
        autoComplete="email"
        required
        value={email}
        onChange={(event) => setEmail(event.target.value)}
      />
    </div>
  );

  const passwordField = (autoComplete: string) => (
    <div className="space-y-2">
      <Label htmlFor="password">รหัสผ่าน</Label>
      <Input
        id="password"
        type="password"
        autoComplete={autoComplete}
        required
        minLength={tab === "signup" ? 8 : undefined}
        value={password}
        onChange={(event) => setPassword(event.target.value)}
      />
    </div>
  );

  const submit = (label: string) => (
    <Button type="submit" className="w-full" disabled={busy}>
      {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
      {label}
    </Button>
  );

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-10 text-foreground">
      <div className="w-full max-w-sm">
        <Link to="/" className="mb-8 flex justify-center">
          <OneRunLogo />
        </Link>
        <div className="rounded-2xl border border-border bg-card p-6 shadow-sm">
          {tab === "forgot" ? (
            <form onSubmit={forgot} className="space-y-4">
              <h1 className="text-lg font-bold">ลืมรหัสผ่าน</h1>
              <p className="text-sm text-muted-foreground">
                กรอกอีเมลที่ใช้สมัคร เราจะส่งลิงก์ตั้งรหัสผ่านใหม่ให้
              </p>
              {emailField}
              {submit("ส่งลิงก์ตั้งรหัสผ่านใหม่")}
              <button
                type="button"
                className="w-full text-sm text-primary"
                onClick={() => setTab("signin")}
              >
                กลับไปหน้าเข้าสู่ระบบ
              </button>
            </form>
          ) : (
            <Tabs value={tab} onValueChange={(value) => setTab(value as "signin" | "signup")}>
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="signin">เข้าสู่ระบบ</TabsTrigger>
                <TabsTrigger value="signup">สมัครฟรี</TabsTrigger>
              </TabsList>
              <TabsContent value="signin">
                <form onSubmit={signIn} className="mt-4 space-y-4">
                  {googleButton}
                  {emailField}
                  {passwordField("current-password")}
                  {submit("เข้าสู่ระบบ")}
                  <button
                    type="button"
                    className="w-full text-sm text-primary"
                    onClick={() => setTab("forgot")}
                  >
                    ลืมรหัสผ่าน?
                  </button>
                </form>
              </TabsContent>
              <TabsContent value="signup">
                <form onSubmit={signUp} className="mt-4 space-y-4">
                  <p className="rounded-lg bg-primary/10 p-3 text-sm text-primary">
                    ทดลองใช้ฟรี 5 วัน ไม่ต้องผูกบัตร
                  </p>
                  {googleButton}
                  {emailField}
                  {passwordField("new-password")}
                  {submit("สมัครและเริ่มทดลองใช้")}
                  <p className="text-center text-xs leading-5 text-muted-foreground">
                    การสมัครถือว่าคุณยอมรับ{" "}
                    <Link to="/terms" target="_blank" className="underline hover:text-foreground">
                      เงื่อนไขการใช้งาน
                    </Link>{" "}
                    และ{" "}
                    <Link to="/privacy" target="_blank" className="underline hover:text-foreground">
                      นโยบายความเป็นส่วนตัว
                    </Link>
                  </p>
                </form>
              </TabsContent>
            </Tabs>
          )}
          <Turnstile ref={turnstileRef} className="mt-4 flex min-h-[65px] justify-center" />
          {notice && <p className="mt-4 rounded-lg bg-muted p-3 text-sm">{notice}</p>}
        </div>
      </div>
    </main>
  );
}
