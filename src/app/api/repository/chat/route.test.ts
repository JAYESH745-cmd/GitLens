import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
const main = vi.hoisted(() => vi.fn());
vi.mock("@/app/api/chat/repo/route", () => ({ POST: main }));
import { POST } from "./route";

describe("workspace chat adapter", () => {
  it("forwards the feature action to the authenticated route and translates events", async () => {
    main.mockResolvedValue(new Response('{"type":"content","text":"Hello"}\n{"type":"complete"}\n'));
    const response = await POST(new NextRequest("http://localhost/api/repository/chat", { method: "POST", headers: { origin: "http://localhost", "content-type": "application/json", cookie: "session=abc" }, body: JSON.stringify({ repo: "owner/repo", question: "Find similar", depth: "quick", action: "similar" }) }));
    const forwarded = main.mock.calls[0][0] as NextRequest;
    expect(await forwarded.json()).toMatchObject({ action: "similar", repoDetails: { owner: "owner", repo: "repo" } });
    expect(forwarded.headers.get("cookie")).toBe("session=abc");
    expect(await response.text()).toBe('{"type":"delta","text":"Hello"}\n{"type":"done"}\n');
  });
});
