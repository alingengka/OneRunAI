/**
 * "Allow Claude to use your OneRun account": the authorization endpoint of
 * OneRun's own OAuth server for the Claude connector (src/lib/api/oauth.server.ts).
 * Claude opens it with the standard OAuth query (client_id, redirect_uri,
 * PKCE code_challenge, state…); the person signs in with OneRun if needed.
 */
import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, ShieldCheck } from "lucide-react";
import { OneRunLogo } from "@/components/brand/OneRunLogo";
import { Button } from "@/components/ui/button";
import { useSession } from "@/lib/auth";
import { decideAuthorization, describeAuthorization } from "@/lib/api/oauth.functions";

const KEYS = [
  "response_type",
  "client_id",
  "redirect_uri",
  "code_challenge",
  "code_challenge_method",
  "state",
  "scope",
  "resource",
] as const;
type Search = Partial<Record<(typeof KEYS)[number], string>>;

type Details = { clientName: string; trust: "claude" | "local" };

const MESSAGES: Record<string, string> = {
  unknown_client: "ไม่รู้จักแอปที่ขอเชื่อมต่อ กรุณากดเชื่อมต่อจากในแอป Claude อีกครั้ง",
  bad_redirect:
    "คำขอนี้จะส่งการเข้าสู่ระบบไปที่อื่นที่ไม่ใช่ Claude เพื่อความปลอดภัยของบัญชี OneRun จึงไม่อนุญาต",
};

export const Route = createFileRoute("/oauth/consent")({
  // Keep every value as text: the router would read "123" as a number.
  validateSearch: (search: Record<string, unknown>): Search =>
    Object.fromEntries(
      KEYS.filter((key) => search[key] != null).map((key) => [key, String(search[key])]),
    ),
  head: () => ({
    meta: [{ title: "เชื่อมต่อ Claude — OneRunAI" }, { name: "robots", content: "noindex" }],
  }),
  component: ConsentPage,
});

function ConsentPage() {
  const params = Route.useSearch();
  const { session, ready } = useSession();
  const describe = useServerFn(describeAuthorization);
  const decide = useServerFn(decideAuthorization);
  const [details, setDetails] = useState<Details | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const signedIn = !!session;

  useEffect(() => {
    if (!ready) return;
    if (!params.client_id) {
      setError("ลิงก์ไม่ครบ กรุณากดเชื่อมต่อจากในแอป Claude อีกครั้ง");
      return;
    }
    if (!signedIn) {
      // the whole query comes back after signing in
      const back = `${window.location.pathname}${window.location.search}`;
      window.location.href = `/login?redirect=${encodeURIComponent(back)}`;
      return;
    }
    let alive = true;
    describe({ data: params })
      .then((result) => {
        if (!alive) return;
        if (result.ok) {
          setDetails({ clientName: result.clientName, trust: result.trust });
        } else if (result.redirect) {
          // a broken request from a trusted app: tell the app
          window.location.href = result.redirect;
        } else {
          setError(
            MESSAGES[result.message] ?? "คำขอไม่ถูกต้อง กรุณากดเชื่อมต่อจากในแอป Claude อีกครั้ง",
          );
        }
      })
      .catch(() => {
        if (alive) setError("ตรวจสอบคำขอไม่สำเร็จ กรุณาลองใหม่");
      });
    return () => {
      alive = false;
    };
    // once per request and sign-in, not on every token refresh
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, signedIn, params.client_id, params.state]);

  const choose = async (approve: boolean) => {
    setBusy(true);
    try {
      const result = await decide({ data: { approve, params } });
      if ("redirect" in result) {
        window.location.href = result.redirect;
        return;
      }
      setError(MESSAGES[result.error] ?? "ทำรายการไม่สำเร็จ กรุณาลองใหม่");
    } catch {
      setError("ทำรายการไม่สำเร็จ กรุณาลองใหม่");
    }
    setBusy(false);
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-10 text-foreground">
      <div className="w-full max-w-sm">
        <Link to="/" className="mb-8 flex justify-center">
          <OneRunLogo />
        </Link>
        <div className="rounded-2xl border border-border bg-card p-6 shadow-sm">
          {error ? (
            <p className="text-sm text-destructive">{error}</p>
          ) : !details ? (
            <div className="flex justify-center py-6">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-primary" />
                <h1 className="text-lg font-bold">อนุญาตให้ {details.clientName} ใช้ OneRun?</h1>
              </div>
              <p className="text-sm text-muted-foreground">
                {details.trust === "claude"
                  ? "Claude จะทำซับจากคลิปของคุณด้วย OneRun ได้"
                  : "แอปบนเครื่องนี้ (เช่น Claude Code) จะทำซับจากคลิปของคุณด้วย OneRun ได้"}
              </p>
              <ul className="list-disc space-y-1 pl-5 text-sm">
                <li>ถอดเสียงเป็นซับลาว ไทย หรืออังกฤษ</li>
                <li>ใช้โควตาในแพ็กเกจ OneRun ของคุณ เหมือนใช้บนเว็บ</li>
                <li>ดูสถานะแพ็กเกจและโควตาที่เหลือ</li>
              </ul>
              <p className="text-xs text-muted-foreground">
                บัญชี: {session?.user.email ?? ""} · ยกเลิกการเชื่อมต่อได้ทุกเมื่อที่หน้า “แพ็กเกจ”
              </p>
              <div className="grid grid-cols-2 gap-2">
                <Button variant="outline" disabled={busy} onClick={() => void choose(false)}>
                  ไม่อนุญาต
                </Button>
                <Button disabled={busy} onClick={() => void choose(true)}>
                  {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  อนุญาต
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
