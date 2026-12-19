/**
 * ARAMA REDDİ — arayan taraf.
 *
 * Aranan kişi uygulaması kapalıyken bildirimdeki "Reddet"e basarsa ret bilgisi
 * P2P üzerinden gelemez. Bu modül, arama bildirimi gönderildikten sonra kısa
 * bir süre sunucuya sorar (arama_red_kontrol); ret görülürse
 * "sohbeto:call-declined" olayını yayar ve kabuk bunu motora iletir.
 *
 * Sunucu tarafı (supabase/arama.sql) kurulmamışsa yoklama sessizce durur.
 */
import { supabase } from "@/lib/supabase";

/** Zil süresi boyunca yoklanır; motorun kendi zaman aşımı da 45 sn'dir. */
export const DECLINE_WATCH_MS = 45000;
export const DECLINE_POLL_MS = 2000;

type CheckFn = (phone: string) => Promise<boolean | null>;

/** true = reddedildi, false = henüz değil, null = sunucu desteklemiyor/hata. */
async function checkDeclined(phone: string): Promise<boolean | null> {
  const { data, error } = await supabase.rpc("arama_red_kontrol", { p_to: phone });
  if (error) return null;
  return data === true;
}

const watchers = new Map<string, () => void>();

/** Bir numara için yoklamayı durdurur (arama cevaplandı / bitti). */
export function stopDeclineWatch(phone?: string): void {
  if (phone) {
    watchers.get(phone)?.();
    return;
  }
  [...watchers.values()].forEach((stop) => stop());
}

/**
 * Numaraya yapılan aramanın reddedilip reddedilmediğini izler.
 * Aynı numara için ikinci çağrı öncekini yeniler (çift yoklama olmaz).
 */
export function watchCallDecline(
  phone: string,
  onDeclined: (phone: string) => void,
  opts: { check?: CheckFn; pollMs?: number; watchMs?: number } = {},
): () => void {
  const check = opts.check ?? checkDeclined;
  const pollMs = opts.pollMs ?? DECLINE_POLL_MS;
  const watchMs = opts.watchMs ?? DECLINE_WATCH_MS;

  watchers.get(phone)?.();

  let stopped = false;
  let busy = false;
  const startedAt = Date.now();
  const stop = () => {
    if (stopped) return;
    stopped = true;
    clearInterval(timer);
    if (watchers.get(phone) === stop) watchers.delete(phone);
  };
  const tick = async () => {
    if (stopped || busy) return;
    if (Date.now() - startedAt > watchMs) return stop();
    busy = true;
    let res: boolean | null = null;
    try {
      res = await check(phone);
    } catch {
      res = null;
    }
    busy = false;
    if (stopped) return;
    if (res === null) return stop(); // sunucu tarafı kurulu değil → sessizce bırak
    if (res) {
      stop();
      onDeclined(phone);
    }
  };
  const timer = setInterval(() => void tick(), pollMs);
  watchers.set(phone, stop);
  return stop;
}

/** Arama bildirimi gönderildi: reddi izle, görülürse pencereye olay yay. */
export function watchCallDeclineForPush(phone: string): void {
  if (typeof window === "undefined") return;
  watchCallDecline(phone, (p) => {
    window.dispatchEvent(new CustomEvent("sohbeto:call-declined", { detail: { phone: p } }));
  });
}
