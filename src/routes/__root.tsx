import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { Toaster } from "@/components/ui/sonner";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

/**
 * A page left open across a deploy asks for code files that the new version
 * replaced. Only a full reload fixes that.
 */
const STALE_CODE =
  /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Loading chunk .* failed/i;

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  const stale = STALE_CODE.test(String((error as Error | undefined)?.message ?? error));
  useEffect(() => {
    if (stale) {
      // reload once by itself; if it fails again within a minute, show the page
      let last = 0;
      try {
        last = Number(sessionStorage.getItem("onerun-stale-reload") ?? 0);
        sessionStorage.setItem("onerun-stale-reload", String(Date.now()));
      } catch {
        /* no storage: reload anyway, the guard is only against a loop */
      }
      if (Date.now() - last > 60_000) {
        window.location.reload();
        return;
      }
    }
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error, stale]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {stale
            ? "เว็บเพิ่งอัปเดตเป็นเวอร์ชันใหม่ กด Try again เพื่อโหลดหน้าใหม่"
            : "Something went wrong on our end. You can try refreshing or head back home."}
        </p>
        {/* in-app browsers (Facebook, LINE, TikTok…) cause most of these */}
        {typeof navigator !== "undefined" &&
          /FBAN|FBAV|Instagram|Line\/|TikTok|musical_ly|Messenger/i.test(navigator.userAgent) && (
            <p className="mt-3 text-sm text-foreground">
              เปิดจากในแอปอยู่ ลองกด ••• แล้วเลือก “เปิดใน Safari / Chrome”
            </p>
          )}
        {/* the reason, small, so a screenshot tells us what broke */}
        <p className="mt-3 break-words font-mono text-[11px] text-muted-foreground/70">
          {String((error as Error | undefined)?.message ?? error).slice(0, 180)}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              if (stale) {
                window.location.reload();
                return;
              }
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "OneRunAI" },
      {
        name: "description",
        content:
          "AI video editor for accurate Lao subtitles, dead-air removal, and ready-to-post short videos.",
      },
      { name: "author", content: "OneRunAI" },
      { property: "og:title", content: "OneRunAI" },
      {
        property: "og:description",
        content: "Create accurate Lao subtitles and polished short videos.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "icon", href: "/favicon.ico", sizes: "48x48" },
      { rel: "icon", href: "/favicon-32.png", sizes: "32x32", type: "image/png" },
      // the cut line has to contrast with the browser tab: dark tabs get the dark mark
      {
        rel: "icon",
        href: "/favicon-light.svg",
        type: "image/svg+xml",
        media: "(prefers-color-scheme: light)",
      },
      {
        rel: "icon",
        href: "/favicon.svg",
        type: "image/svg+xml",
        media: "(prefers-color-scheme: dark)",
      },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
      { rel: "manifest", href: "/site.webmanifest" },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Archivo+Black&family=Anton&family=Bebas+Neue&family=Bricolage+Grotesque:wght@700&family=Inter:wght@400;600;700;800;900&family=Space+Grotesk:wght@500;600;700&family=Playfair+Display:wght@700;900&family=Great+Vibes&family=Caveat:wght@700&family=Instrument+Serif&family=Kanit:wght@400;600;700;900&family=Mitr:wght@400;600;700&family=Prompt:wght@400;600;700;800&family=Bai+Jamjuree:wght@400;600;700&family=Noto+Sans+Thai:wght@400;500;600;700;900&family=Noto+Serif+Thai:wght@400;700&family=Noto+Sans+Lao:wght@400;600;700;900&family=Noto+Sans+Lao+Looped:wght@400;600;700;900&family=Noto+Serif+Lao:wght@400;700&display=swap",
      },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="lo" className="dark">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

/** Phones place toasts under the header, clear of the editing controls. */
function usePhoneLayout() {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(max-width: 1023px)");
    const update = () => setPhone(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return phone;
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const phone = usePhoneLayout();

  return (
    <QueryClientProvider client={queryClient}>
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      <Outlet />
      {/* Phones: just under the header, over the top of the preview, so
          messages never cover the controls and timeline below it. */}
      <Toaster
        position="top-center"
        visibleToasts={phone ? 2 : 3}
        mobileOffset={{ top: "calc(4.25rem + env(safe-area-inset-top))" }}
        {...(phone ? { offset: { top: "4.25rem" } } : {})}
      />
    </QueryClientProvider>
  );
}
