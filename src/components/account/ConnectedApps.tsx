/**
 * Apps (Claude) the customer allowed to use their OneRun account through the
 * connector, with a button to disconnect; an invitation to connect when there are none.
 */
import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { disconnectConnectedApp, listConnectedApps } from "@/lib/api/oauth.functions";

type App = { clientId: string; name: string; grantedAt: string; lastUsedAt: string | null };

const when = (value: string) => new Date(value).toLocaleString("th-TH");

export function ConnectedApps() {
  const list = useServerFn(listConnectedApps);
  const disconnect = useServerFn(disconnectConnectedApp);
  const [apps, setApps] = useState<App[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let alive = true;
    list()
      .then((result) => {
        if (alive) setApps(result);
      })
      // signed out or offline: just the invitation
      .catch(() => undefined)
      .finally(() => {
        if (alive) setLoaded(true);
      });
    return () => {
      alive = false;
    };
  }, [list]);

  if (!loaded) return null;
  if (!apps.length) {
    return (
      <section className="rounded-2xl border border-border bg-card p-4 text-sm">
        <div className="font-medium">ใช้ OneRun กับ Claude</div>
        <p className="mt-1 text-muted-foreground">
          เชื่อมบัญชีนี้กับ Claude แล้วสั่งทำซับลาวจากคลิปในแชทได้เลย ใช้โควตาเดียวกับบนเว็บ
        </p>
        <Link to="/claude" className="mt-2 inline-block font-medium text-primary underline">
          ดูวิธีเชื่อมต่อ
        </Link>
      </section>
    );
  }

  const revoke = async (app: App) => {
    setBusy(app.clientId);
    try {
      await disconnect({ data: { clientId: app.clientId } });
      setApps((all) => all.filter((a) => a.clientId !== app.clientId));
      toast.success(`ยกเลิกการเชื่อมต่อ ${app.name} แล้ว`);
    } catch {
      toast.error("ยกเลิกการเชื่อมต่อไม่สำเร็จ กรุณาลองใหม่");
    }
    setBusy(null);
  };

  return (
    <section className="space-y-3">
      <h2 className="text-lg font-bold">แอปที่เชื่อมต่อ</h2>
      <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
        {apps.map((app) => (
          <li key={app.clientId} className="flex items-center justify-between gap-3 p-4 text-sm">
            <div>
              <div className="font-medium">{app.name}</div>
              <div className="text-xs text-muted-foreground">
                อนุญาตเมื่อ {when(app.grantedAt)}
                {app.lastUsedAt ? ` · ใช้ล่าสุด ${when(app.lastUsedAt)}` : ""}
              </div>
            </div>
            <Button
              variant="outline"
              size="sm"
              disabled={busy === app.clientId}
              onClick={() => void revoke(app)}
            >
              {busy === app.clientId && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              ยกเลิกการเชื่อมต่อ
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
