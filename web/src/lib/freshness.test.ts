import { describe, expect, it } from "vitest";
import { freshness } from "./freshness";

const now = Date.parse("2026-12-25T12:00:00Z");
const synced = (secondsAgo: number, lag: number | null = 0) => ({
  lastSyncAt: new Date(now - secondsAgo * 1000).toISOString(),
  lag,
});

describe("fraîcheur des données", () => {
  it("n'annonce « À jour » que si l'indexeur vient de vérifier", () => {
    expect(freshness("live", synced(5), now)).toEqual({ tone: "good", label: "À jour" });
    expect(freshness("live", synced(5, 2), now).tone).toBe("good");
    expect(freshness("live", synced(7200), now)).toMatchObject({ tone: "bad", label: expect.stringContaining("arrêtées") });
  });

  it("signale le retard, l'attente et la coupure", () => {
    expect(freshness("live", synced(5, 13), now)).toEqual({ tone: "wait", label: "Retard de 13 bloc(s)" });
    expect(freshness("live", { lastSyncAt: null, lag: null }, now).tone).toBe("wait");
    expect(freshness("live", undefined, 0).tone).toBe("wait");
    expect(freshness("offline", synced(5), now).tone).toBe("bad");
  });
});
