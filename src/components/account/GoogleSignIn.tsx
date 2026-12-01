/**
 * "Sign in with Google" that runs on our own page (Google Identity Services):
 * Google's popup and One Tap say "continue to onerunai.com", and the ID token
 * goes straight to Supabase (signInWithIdToken), instead of a redirect through
 * the Supabase domain.
 *
 * If Google's script cannot load (blocked, offline), `fallback` is shown: the
 * redirect sign-in, which works everywhere.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";

/** The OAuth client "OneRunAI Web"; a client ID is public, not a secret. */
const CLIENT_ID =
  (import.meta.env["VITE_GOOGLE_CLIENT_ID"] as string | undefined) ||
  "726505332420-ajguuolj806af0de5q0q2h9uoork1k6q.apps.googleusercontent.com";
const SCRIPT = "https://accounts.google.com/gsi/client";

type Credential = { credential?: string };
type GoogleId = {
  initialize: (options: Record<string, unknown>) => void;
  renderButton: (el: HTMLElement, options: Record<string, unknown>) => void;
  prompt: () => void;
  cancel: () => void;
};
type GoogleWindow = Window & { google?: { accounts?: { id?: GoogleId } } };

let scriptPromise: Promise<GoogleId> | null = null;

function loadGoogle(): Promise<GoogleId> {
  const ready = () => (window as GoogleWindow).google?.accounts?.id;
  const now = ready();
  if (now) return Promise.resolve(now);
  scriptPromise ??= new Promise<GoogleId>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT;
    script.async = true;
    script.onload = () => {
      const id = ready();
      if (id) resolve(id);
      else reject(new Error("Google sign-in did not load"));
    };
    script.onerror = () => {
      scriptPromise = null;
      reject(new Error("Google sign-in did not load"));
    };
    document.head.appendChild(script);
  });
  return scriptPromise;
}

/** A random nonce, and its SHA-256 (Google gets the hash, Supabase the raw value). */
async function makeNonce(): Promise<{ raw: string; hashed: string }> {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const raw = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw));
  const hashed = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join(
    "",
  );
  return { raw, hashed };
}

type Props = {
  /** after Supabase has the session */
  onSignedIn: () => void | Promise<void>;
  onError: (message: string) => void;
  /** shown while Google's script loads, and instead of it if it cannot */
  fallback: ReactNode;
  /** button wording: "continue_with" or "signup_with" */
  text?: "continue_with" | "signup_with" | "signin_with";
  /** also offer One Tap (the account chip in the corner) */
  oneTap?: boolean;
};

export function GoogleSignIn({ onSignedIn, onError, fallback, text, oneTap }: Props) {
  const box = useRef<HTMLDivElement | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const handlers = useRef({ onSignedIn, onError });
  handlers.current = { onSignedIn, onError };

  useEffect(() => {
    let alive = true;
    let google: GoogleId | null = null;
    void (async () => {
      try {
        const [id, nonce] = await Promise.all([loadGoogle(), makeNonce()]);
        if (!alive || !box.current) return;
        google = id;
        id.initialize({
          client_id: CLIENT_ID,
          nonce: nonce.hashed,
          ux_mode: "popup",
          use_fedcm_for_prompt: true,
          use_fedcm_for_button: true,
          itp_support: true,
          context: "signin",
          callback: async ({ credential }: Credential) => {
            if (!credential) return;
            const { error } = await supabase.auth.signInWithIdToken({
              provider: "google",
              token: credential,
              nonce: nonce.raw,
            });
            if (error) handlers.current.onError(error.message);
            else await handlers.current.onSignedIn();
          },
        });
        const width = Math.min(400, Math.max(200, Math.round(box.current.clientWidth)));
        id.renderButton(box.current, {
          type: "standard",
          theme: "outline",
          size: "large",
          shape: "pill",
          text: text ?? "continue_with",
          logo_alignment: "center",
          width,
          locale: "th",
        });
        setState("ready");
        if (oneTap) id.prompt();
      } catch {
        if (alive) setState("failed");
      }
    })();
    return () => {
      alive = false;
      google?.cancel();
    };
  }, [text, oneTap]);

  return (
    <div className="w-full">
      <div
        ref={box}
        className={
          state === "ready" ? "flex min-h-11 w-full justify-center" : "h-0 overflow-hidden"
        }
      />
      {state !== "ready" && fallback}
    </div>
  );
}
