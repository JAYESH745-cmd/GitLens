import { NextRequest, NextResponse } from "next/server";
import { guardMutation, readJsonBody } from "@/lib/api-guards";
import { parseRepositoryInput } from "@/lib/codyn-dashboard";
import { POST as repositoryChat } from "@/app/api/chat/repo/route";

export const maxDuration = 120;

// This workspace uses a different event format; keep both chat surfaces on the
// same authentication, plan, quota and provider path.
export async function POST(request: NextRequest) {
  const denied = guardMutation(request, 10);
  if (denied) return denied;
  let body: { repo?: string; question?: string; depth?: string; action?: string; history?: { role: string; text: string }[] };
  try { body = await readJsonBody(request); } catch { return NextResponse.json({ error: "Invalid JSON request." }, { status: 400 }); }
  const parsed = parseRepositoryInput(body.repo || "");
  if (!parsed || typeof body.question !== "string" || !body.question.trim() || body.question.length > 4000 || !["quick", "deep"].includes(body.depth || "") || (body.action !== undefined && !["chat", "summary", "similar"].includes(body.action))) return NextResponse.json({ error: "Provide a valid repository and question." }, { status: 400 });
  const history = Array.isArray(body.history) ? body.history.slice(-6).filter(item => item && (item.role === "user" || item.role === "assistant") && typeof item.text === "string").map(item => ({ role: item.role === "assistant" ? "model" : "user", content: item.text.slice(0, 4000) })) : [];
  const adapted = new NextRequest(new URL("/api/chat/repo", request.url), { method: "POST", headers: request.headers, body: JSON.stringify({ repoDetails: parsed, query: body.question, action: body.action, history }), signal: request.signal });
  const response = await repositoryChat(adapted);
  if (!response.ok || !response.body) return response;
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let buffer = "";
  const output = response.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      buffer += decoder.decode(chunk, { stream: true });
      const lines = buffer.split("\n"); buffer = lines.pop() || "";
      for (const line of lines) {
        if (!line) continue;
        const event = JSON.parse(line);
        const mapped = event.type === "status" ? { type: "status", text: event.message } : event.type === "content" ? { type: "delta", text: event.text } : event.type === "files" ? { type: "sources", paths: event.files } : event.type === "error" ? { type: "error", text: event.message } : event.type === "complete" ? { type: "done" } : null;
        if (mapped) controller.enqueue(encoder.encode(`${JSON.stringify(mapped)}\n`));
      }
    },
  }));
  return new Response(output, { status: response.status, headers: response.headers });
}
