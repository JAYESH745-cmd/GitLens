import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ repo: vi.fn(), tree: vi.fn(), files: vi.fn(), search: vi.fn(), code: vi.fn(), candidateTree: vi.fn(), gemini: vi.fn() }));
vi.mock("@/lib/github", () => ({ getRepo: mocks.repo, getRepoFileTree: mocks.tree, getFileContentBatch: mocks.files, octokit: { rest: { search: { repos: mocks.search, code: mocks.code }, git: { getTree: mocks.candidateTree } } } }));
vi.mock("@google/genai", () => ({ GoogleGenAI: class { models = { generateContent: mocks.gemini }; } }));
import { findSimilarRepositories, repositoryChatStream, selectChatFiles } from "../repository-chat";

const tree = [
  { path: "README.md", type: "blob" as const, sha: "readme", size: 500 },
  { path: "src/main.ts", type: "blob" as const, sha: "shared", size: 800 },
  { path: ".env.local", type: "blob" as const, sha: "secret", size: 400 },
];
describe("repository chat", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("GEMINI_API_KEY", "gemini-test"); vi.stubEnv("OPENAI_API_KEY", "openai-test");
    mocks.gemini.mockResolvedValue({ text: "A summary." });
    mocks.repo.mockResolvedValue({ default_branch: "main", description: "A useful project", private: false });
    mocks.tree.mockResolvedValue({ tree, treeSha: "revision" });
    mocks.files.mockResolvedValue([{ path: "src/main.ts", content: "export function unusuallySpecificFunctionName() {}" }]);
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
  it("excludes secrets when selecting context", () => expect(selectChatFiles(tree, "summarize").map(file => file.path)).not.toContain(".env.local"));
  it.each([false, true])("selects the provider from the server plan (premium=%s)", async premium => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ choices: [{ message: { content: "A summary." } }] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const events = [];
    for await (const event of repositoryChatStream({ owner: "owner", repo: "repo", question: "Summary", action: "summary", premium, actorId: "user" })) events.push(event);
    if (premium) {
      expect(fetchMock.mock.calls[0][0]).toContain("api.openai.com");
      expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe("Bearer openai-test");
      expect(mocks.gemini).not.toHaveBeenCalled();
    } else {
      expect(fetchMock).not.toHaveBeenCalled();
      expect(mocks.gemini).toHaveBeenCalledOnce();
    }
    expect(events).toContainEqual(expect.objectContaining({ type: "content", text: "A summary." }));
    expect(mocks.files.mock.calls[0][3]).toMatchObject({ actorId: "user" });
  });
  it("uses the Gemini default and bounds conversation history", async () => {
    vi.stubEnv("GEMINI_CHAT_MODEL", "");
    for await (const event of repositoryChatStream({ owner: "owner", repo: "repo", question: "Summary", action: "summary", premium: false, actorId: "user", history: Array.from({ length: 10 }, () => ({ role: "user" as const, content: "x".repeat(4000) })) })) {
      if (event.type === "complete") break;
    }
    const request = mocks.gemini.mock.calls[0][0];
    expect(request.model).toBe("gemini-3.1-flash-lite");
    expect(request.contents).toHaveLength(7);
    expect(request.contents[0].parts[0].text).toHaveLength(1000);
  });
  it("compares matching content hashes and reports incomplete search", async () => {
    mocks.search.mockResolvedValue({ data: { items: [] } });
    mocks.code.mockResolvedValue({ data: { items: [{ repository: { owner: { login: "other" }, name: "renamed", full_name: "other/renamed", private: false, description: null, html_url: "https://github.com/other/renamed", fork: false, default_branch: "main" } }] } });
    mocks.candidateTree.mockResolvedValue({ data: { tree: [{ type: "blob", sha: "shared", path: "different.ts" }], truncated: false } });
    const result = await findSimilarRepositories("owner", "repo", tree, "description of useful project");
    expect(result).toContain("https://github.com/other/renamed");
    expect(result).toContain("1 identical file content hash");
    expect(result).toContain("src/main.ts");
    expect(result).toContain("different.ts");
    expect(result).toContain("does not search all of GitHub");
  });
  it("does not search GitHub for private repositories", async () => {
    mocks.repo.mockResolvedValue({ default_branch: "main", private: true });
    const consume = async () => { const events = []; for await (const event of repositoryChatStream({ owner: "owner", repo: "repo", question: "Find similar", action: "similar", premium: false, actorId: "user" })) events.push(event); return events; };
    await expect(consume()).rejects.toThrow("public repositories only");
    expect(mocks.search).not.toHaveBeenCalled();
  });
});
