import { describe, expect, it, vi } from "vitest";
import { PATIENCE_MS, prefetchRoute } from "./prefetch";

const fakeLoader = (impl?: (name: string) => Promise<unknown>) => ({
  load: vi.fn((name: string) => (impl ? impl(name) : Promise.resolve({ name }))) as never,
});

describe("prefetchRoute", () => {
  it("requests exactly the datasets of the opened route", () => {
    const loader = fakeLoader();
    void prefetchRoute(loader, "#/");
    expect((loader.load as unknown as ReturnType<typeof vi.fn>).mock.calls.map((c) => c[0])).toEqual(["overview.json", "propagation.json", "provenance.json"]);
  });

  it("requests the model file for the model route and nothing for unknown routes", () => {
    const model = fakeLoader();
    void prefetchRoute(model, "#/model");
    expect((model.load as unknown as ReturnType<typeof vi.fn>).mock.calls.map((c) => c[0])).toEqual(["model.json"]);

    const unknown = fakeLoader();
    void prefetchRoute(unknown, "#/nowhere");
    expect((unknown.load as unknown as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(0);
  });

  it("attaches a rejection handler so a failed load is not reported as unhandled", () => {
    const catchSpy = vi.fn();
    const failing = { catch: catchSpy };
    const loader = { load: vi.fn(() => failing) } as never;
    expect(() => prefetchRoute(loader, "#/")).not.toThrow();
    expect(catchSpy).toHaveBeenCalledTimes(3);
  });

  it("draws the overview once its data is here, never later than its patience, and other pages at once", async () => {
    vi.useFakeTimers();
    let drawn = "";
    const never = fakeLoader(() => new Promise(() => undefined));
    void prefetchRoute(never, "#/").then(() => { drawn += "overview "; });
    void prefetchRoute(never, "#/model").then(() => { drawn += "model "; });
    await vi.advanceTimersByTimeAsync(PATIENCE_MS - 1);
    expect(drawn).toBe("model ");
    void prefetchRoute(fakeLoader(), "#/").then(() => { drawn += "ready "; });
    void prefetchRoute(fakeLoader(() => Promise.reject(new Error("offline"))), "#/").then(() => { drawn += "failed "; });
    await vi.advanceTimersByTimeAsync(0);
    expect(drawn).toBe("model ready failed ");
    await vi.advanceTimersByTimeAsync(1);
    expect(drawn).toContain("overview");
    vi.useRealTimers();
  });
});
