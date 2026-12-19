import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase", () => ({ supabase: { rpc: vi.fn() } }));

import { watchCallDecline } from "@/pwa/callDecline";

describe("arama reddi izleme", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("karşı taraf reddedince arayana bir kez haber verir ve yoklamayı durdurur", async () => {
    const answers = [false, false, true, true];
    const check = vi.fn(async () => answers.shift() ?? true);
    const onDeclined = vi.fn();
    watchCallDecline("+905550000001", onDeclined, { check, pollMs: 2000, watchMs: 45000 });

    await vi.advanceTimersByTimeAsync(4000);
    expect(onDeclined).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2000);
    expect(onDeclined).toHaveBeenCalledTimes(1);
    expect(onDeclined).toHaveBeenCalledWith("+905550000001");

    await vi.advanceTimersByTimeAsync(20000);
    expect(check).toHaveBeenCalledTimes(3);
  });

  it("ret gelmezse 45 saniye sonra yoklamayı bırakır", async () => {
    const check = vi.fn(async () => false);
    const onDeclined = vi.fn();
    watchCallDecline("+905550000002", onDeclined, { check, pollMs: 2000, watchMs: 45000 });

    await vi.advanceTimersByTimeAsync(120000);
    expect(onDeclined).not.toHaveBeenCalled();
    expect(check.mock.calls.length).toBeLessThanOrEqual(23);
    expect(check.mock.calls.length).toBeGreaterThanOrEqual(21);
  });

  it("sunucu tarafı kurulu değilse (hata) sessizce durur", async () => {
    const check = vi.fn(async () => null);
    const onDeclined = vi.fn();
    watchCallDecline("+905550000003", onDeclined, { check, pollMs: 2000, watchMs: 45000 });

    await vi.advanceTimersByTimeAsync(30000);
    expect(check).toHaveBeenCalledTimes(1);
    expect(onDeclined).not.toHaveBeenCalled();
  });
});
