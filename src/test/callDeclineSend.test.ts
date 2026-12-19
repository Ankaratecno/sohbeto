import { describe, expect, it } from "vitest";
import { buildDeclineBody, rememberRing, RING_TTL_MS } from "@/pwa/callDeclineSend";

describe("uygulama içinden Reddet → sunucuya ret paketi", () => {
  it("APK: cihaz kimliği ve arayanın numarasıyla reddeder", () => {
    expect(buildDeclineBody("90 555 000 00 01", { token: "t1", secret: "s1" })).toEqual({
      op: "decline",
      token: "t1",
      secret: "s1",
      from: "+905550000001",
    });
  });

  it("PWA: o arayandan gelen zil kimliğiyle reddeder", () => {
    rememberRing("+905550000002", "ring-abc", 1000);
    expect(buildDeclineBody("905550000002", null, 2000)).toEqual({ op: "decline", ring: "ring-abc" });
  });

  it("PWA: zil kimliği bayatsa ya da başka arayana aitse ret gönderilmez", () => {
    rememberRing("+905550000003", "ring-old", 1000);
    expect(buildDeclineBody("+905550000003", null, 1000 + RING_TTL_MS + 1)).toBeNull();
    expect(buildDeclineBody("+905550000004", null, 2000)).toBeNull();
  });

  it("arayan numarası yoksa ret gönderilmez", () => {
    expect(buildDeclineBody("", { token: "t1", secret: "s1" })).toBeNull();
  });
});
