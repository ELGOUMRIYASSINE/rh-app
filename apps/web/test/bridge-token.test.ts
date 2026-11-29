import { describe, expect, it } from "vitest";
import { isBridgeRequestAllowed } from "@/server/bridge-token";

const TOKEN = "s3cr3t-key-0123456789abcdefghijkl";
const req = (opts: { header?: string; query?: string } = {}) =>
  new Request(`https://yghr.test/iclock/cdata?SN=A2MC0001&table=ATTLOG${opts.query !== undefined ? `&token=${encodeURIComponent(opts.query)}` : ""}`, {
    headers: opts.header !== undefined ? { "x-yghr-bridge-token": opts.header } : {},
  });

describe("isBridgeRequestAllowed", () => {
  it("allows any request for a device without a key (plain ADMS, unchanged behaviour)", () => {
    expect(isBridgeRequestAllowed({ bridgeToken: null }, req())).toBe(true);
    expect(isBridgeRequestAllowed({ bridgeToken: null }, req({ header: "whatever" }))).toBe(true);
  });

  it("allows the right key, in the header or in the query string", () => {
    expect(isBridgeRequestAllowed({ bridgeToken: TOKEN }, req({ header: TOKEN }))).toBe(true);
    expect(isBridgeRequestAllowed({ bridgeToken: TOKEN }, req({ query: TOKEN }))).toBe(true);
  });

  it("refuses a missing key", () => {
    expect(isBridgeRequestAllowed({ bridgeToken: TOKEN }, req())).toBe(false);
    expect(isBridgeRequestAllowed({ bridgeToken: TOKEN }, req({ header: "" }))).toBe(false);
  });

  it("refuses a wrong key (same length or not)", () => {
    expect(isBridgeRequestAllowed({ bridgeToken: TOKEN }, req({ header: TOKEN.replace("s", "S") }))).toBe(false);
    expect(isBridgeRequestAllowed({ bridgeToken: TOKEN }, req({ header: "short" }))).toBe(false);
    expect(isBridgeRequestAllowed({ bridgeToken: TOKEN }, req({ query: `${TOKEN}x` }))).toBe(false);
  });
});
