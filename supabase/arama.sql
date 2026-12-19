-- ============================================================================
-- SOHBETO — ARAMA REDDİ (Cevapla / Reddet akışı)
-- Kendi Supabase projende: SQL Editor > New query > yapıştır > RUN
-- Tekrar çalıştırılabilir (idempotent). fcm.sql'den SONRA çalıştır.
--
-- SORUN
--   Aranan kişi uygulaması KAPALIYKEN bildirimdeki "Reddet"e basınca ret
--   bilgisi arayana ulaşmıyordu (P2P kanalı yok). Arayan 25-45 sn boyunca
--   "Aranıyor..." ekranında bekliyordu.
--
-- ÇÖZÜM
--   send-push, arama bildirimi yollarken buraya bir "zil kaydı" bırakır.
--   Aranan kişi Reddet'e basınca (uygulama açılmadan) send-push op=decline
--   ile bu kayıt "reddedildi" olarak işaretlenir. Arayanın uygulaması zil
--   çalarken arama_red_kontrol() ile 2 sn'de bir sorar; ret görünce aramayı
--   hemen kapatır.
--
-- GİZLİLİK: burada yalnızca kim kimi aradı + reddedildi mi bilgisi durur,
--   kayıtlar birkaç dakika içinde silinir. Ses/görüntü/mesaj YOKTUR.
-- ============================================================================

create table if not exists public.call_rings (
  id uuid primary key default gen_random_uuid(),
  caller_user uuid not null references auth.users(id) on delete cascade,
  from_phone text,                 -- arayanın sanal numarası (+90...)
  callee_phone text not null,      -- arananın sanal numarası (+90...)
  created_at timestamptz not null default now(),
  declined_at timestamptz
);
create index if not exists call_rings_caller_idx on public.call_rings (caller_user, callee_phone, created_at);
create index if not exists call_rings_callee_idx on public.call_rings (callee_phone, created_at);

-- Tablo yalnızca sunucu (service_role) tarafından yazılır/okunur.
revoke all on public.call_rings from anon, authenticated;
grant all on public.call_rings to service_role;
alter table public.call_rings enable row level security;

-- ----------------------------------------------------------------------------
-- Arayan sorar: "şu numaraya yaptığım arama reddedildi mi?"
-- Yalnızca KENDİ başlattığı (auth.uid()) son 2 dakikadaki aramaları görür.
-- Ret bulunursa kayıt silinir (aynı ret ikinci kez dönmez).
-- ----------------------------------------------------------------------------
create or replace function public.arama_red_kontrol(p_to text)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  v_to text := nullif(regexp_replace(coalesce(p_to,''), '[^0-9]', '', 'g'), '');
  v_n int;
begin
  if auth.uid() is null or v_to is null then return false; end if;
  v_to := '+' || v_to;

  -- Bayat kayıtları temizle (tablo büyümesin).
  delete from public.call_rings where created_at < now() - interval '10 minutes';

  delete from public.call_rings
   where caller_user = auth.uid()
     and callee_phone = v_to
     and declined_at is not null
     and created_at > now() - interval '2 minutes';
  get diagnostics v_n = row_count;
  return v_n > 0;
end $$;
revoke all on function public.arama_red_kontrol(text) from public;
grant execute on function public.arama_red_kontrol(text) to authenticated;

-- BİTTİ. Sonraki adım: send-push fonksiyonunu yeniden deploy et
--   supabase functions deploy send-push
