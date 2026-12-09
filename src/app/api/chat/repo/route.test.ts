import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), entitlement: vi.fn(), consume: vi.fn(), usage: vi.fn(), consumeBudget: vi.fn(), stream: vi.fn(), findRun: vi.fn(), updateRun: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/plans", () => ({ getUserEntitlement: mocks.entitlement, consumeDailyQuery: mocks.consume }));
vi.mock("@/lib/cache", () => ({ getToolBudgetUsage: mocks.usage, consumeToolBudgetUsage: mocks.consumeBudget }));
vi.mock("@/lib/services/repository-chat", () => ({ repositoryChatStream: mocks.stream }));
vi.mock("@/lib/analytics", () => ({ trackAuthenticatedQueryEvent: vi.fn(), trackEvent: vi.fn() }));
vi.mock("@/lib/db", () => ({ prisma: { chatRun: { findFirst: mocks.findRun, update: mocks.updateRun } } }));
import { POST } from "./route";

function request(extra: object = {}) { return new NextRequest("http://localhost/api/chat/repo", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query: "Summarize", repoDetails: { owner: "owner", repo: "repo" }, ...extra }) }); }

describe("repository chat plan and actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("GEMINI_API_KEY", "test-key"); vi.stubEnv("OPENAI_API_KEY", "test-key");
    mocks.auth.mockResolvedValue(null);
    mocks.entitlement.mockResolvedValue({ name: "Free", expiresAt: null, dailyQueryLimit: 10, premiumDailyQueryLimit: 0, modelIds: [] });
    mocks.usage.mockResolvedValue({ remaining: 5 });
    mocks.consume.mockResolvedValue("ok");
    mocks.stream.mockImplementation(async function* () { yield { type: "content", text: "Done", append: true }; yield { type: "complete", relevantFiles: [] }; });
  });
  afterEach(() => vi.unstubAllEnvs());
  it("routes anonymous summary to the free provider and charges the anonymous budget", async () => {
    const response = await POST(request({ action: "summary", modelPreference: "nebius:spoofed" }));
    expect(await response.text()).toContain('"text":"Done"');
    expect(mocks.stream).toHaveBeenCalledWith(expect.objectContaining({ action: "summary", premium: false }));
    expect(mocks.consumeBudget).toHaveBeenCalledWith("repo", "anonymous", expect.any(String), 1);
  });
  it("uses premium only for an active server-side entitlement", async () => {
    mocks.auth.mockResolvedValue({ user: { id: "paid-user" }, accessToken: "github-token" });
    mocks.entitlement.mockResolvedValue({ name: "Pro", expiresAt: "2099-01-01T00:00:00.000Z", dailyQueryLimit: 100, premiumDailyQueryLimit: 20, modelIds: [] });
    const response = await POST(request()); await response.text();
    expect(mocks.stream).toHaveBeenCalledWith(expect.objectContaining({ premium: true, actorId: "paid-user", accessToken: "github-token" }));
    expect(mocks.consume).toHaveBeenCalledWith("paid-user", 100, true, 20, "openai", "repo");
  });
  it("does not consume GPT allowance for similarity search", async () => {
    mocks.auth.mockResolvedValue({ user: { id: "paid-user" } });
    mocks.entitlement.mockResolvedValue({ name: "Pro", expiresAt: "2099-01-01T00:00:00.000Z", dailyQueryLimit: 100, premiumDailyQueryLimit: 20 });
    const response = await POST(request({ action: "similar" })); await response.text();
    expect(mocks.consume).toHaveBeenCalledWith("paid-user", 100, false, 20, "openai", "repo");
    expect(mocks.stream).toHaveBeenCalledWith(expect.objectContaining({ action: "similar" }));
  });
  it("rejects exhausted anonymous budgets and inaccessible runs", async () => {
    mocks.usage.mockResolvedValue({ remaining: 0 });
    expect((await POST(request())).status).toBe(429);
    mocks.usage.mockResolvedValue({ remaining: 1 });
    mocks.findRun.mockResolvedValue(null);
    expect((await POST(request({ runId: "another-users-run" }))).status).toBe(403);
    expect(mocks.stream).not.toHaveBeenCalled();
  });
  it("rejects malformed actions and invalid sessions", async () => {
    expect((await POST(request({ action: "unknown" }))).status).toBe(400);
    mocks.auth.mockResolvedValue({ user: {} });
    expect((await POST(request())).status).toBe(401);
  });
  it("reports a missing provider key before consuming the daily allowance", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    const response = await POST(request());
    expect(response.status).toBe(503);
    expect(mocks.consumeBudget).not.toHaveBeenCalled();
  });
});
