/**
 * ARAMA REDDİ — aranan taraf (uygulamanın İÇİNDEN "Reddet").
 *
 * Uygulama bildirimden yeni açıldıysa arayanla P2P kanalı henüz kurulmamış
 * olabilir; o durumda ret sinyali yolda kaybolur ve arayan çalmaya devam eder.
 * Bu yüzden ret, P2P'ye ek olarak sunucuya da yazılır (send-push op=decline);
 * arayan bunu birkaç saniye içinde görür.
 *
 *  - APK : cihaz token'ı + cihaz sırrı + arayanın numarası
 *  - PWA : arama bildirimiyle gelen zil kimliği (ring)
 */
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "@/lib/supabase";

/** Zil kimliği bu süreden eskiyse kullanılmaz (sunucu penceresiyle aynı). */
export const RING_TTL_MS = 2 * 60 * 1000;

export type DeviceCreds = { token: string; secret: string };
export type DeclineBody =
  | { op: "decline"; token: string; secret: string; from: string }
  | { op: "decline"; ring: string };

const rings = new Map<string, { ring: string; at: number }>();

function normalizePhone(v: unknown): string {
  const d = String(v ?? "").replace(/[^0-9]/g, "");
  return d ? `+${d}` : "";
}

/** Arama bildirimiyle gelen zil kimliğini arayanın numarasıyla hatırla. */
export function rememberRing(from: unknown, ring: unknown, now: number = Date.now()): void {
  const p = normalizePhone(from);
  const r = typeof ring === "string" ? ring.trim() : "";
  if (!p || !r) return;
  rings.set(p, { ring: r, at: now });
}

/** Sunucuya gidecek ret paketi; reddi kanıtlayacak bilgi yoksa null. */
export function buildDeclineBody(
  from: unknown,
  creds: DeviceCreds | null,
  now: number = Date.now(),
): DeclineBody | null {
  const p = normalizePhone(from);
  if (!p) return null;
  if (creds?.token && creds.secret) {
    return { op: "decline", token: creds.token, secret: creds.secret, from: p };
  }
  const known = rings.get(p);
  if (known && now - known.at <= RING_TTL_MS) return { op: "decline", ring: known.ring };
  return null;
}

/** Reddi sunucuya yazar. Başarısızlık sessizdir (P2P reddi zaten denenmiştir). */
export async function reportDeclineToServer(from: unknown, creds: DeviceCreds | null): Promise<boolean> {
  const body = buildDeclineBody(from, creds);
  if (!body) return false;
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/send-push`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`,
      },
      body: JSON.stringify(body),
    });
    if (res.ok) rings.delete(normalizePhone(from));
    return res.ok;
  } catch {
    return false;
  }
}
