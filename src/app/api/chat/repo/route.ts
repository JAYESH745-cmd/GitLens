import { NextRequest, NextResponse } from "next/server";
import { repositoryChatStream, type RepositoryChatAction } from "@/lib/services/repository-chat";
import { parseRepositoryInput } from "@/lib/codyn-dashboard";
import { trackAuthenticatedQueryEvent, trackEvent } from "@/lib/analytics";
import { auth } from "@/lib/auth";
import { consumeToolBudgetUsage, getToolBudgetUsage, type CacheAudience } from "@/lib/cache";
import {
    ANON_COOKIE_NAME,
    getAnonymousActorId,
    getAnonymousCookieIdFromActorId,
    isValidAnonymousCookieId,
} from "@/lib/actor-id";
import { getInvalidSessionApiError, getSessionAuthState, getSessionUserId } from "@/lib/session-guard";
import type { StreamUpdate } from "@/lib/streaming-types";
import { prisma } from "@/lib/db";
import { consumeDailyQuery, getUserEntitlement } from "@/lib/plans";

function getErrorMessage(error: unknown, fallback: string): string {
    return error instanceof Error ? error.message : fallback;
}

function getErrorCode(error: unknown): string | undefined {
    if (!error || typeof error !== "object") return undefined;
    const maybeCode = (error as { code?: unknown }).code;
    return typeof maybeCode === "string" ? maybeCode : undefined;
}

export async function POST(req: NextRequest) {
    const encoder = new TextEncoder();
    try {
        const session = await auth();
        const authState = getSessionAuthState(session);
        if (authState === "invalid") {
            return NextResponse.json(getInvalidSessionApiError(), { status: 401 });
        }

        const userId = getSessionUserId(session);
        const audience: CacheAudience = userId ? "authenticated" : "anonymous";
        const anonCookieValue = req.cookies.get(ANON_COOKIE_NAME)?.value ?? null;
        const validAnonCookie = isValidAnonymousCookieId(anonCookieValue) ? anonCookieValue : null;
        const actorId = userId ?? getAnonymousActorId(req.headers, validAnonCookie);
        const shouldSetAnonCookie = !userId && !validAnonCookie;
        const anonCookieIdToSet = shouldSetAnonCookie ? getAnonymousCookieIdFromActorId(actorId) : null;

        const body = await req.json();
        const { query, repoDetails, history, runId, action } = body;
        const normalizedQuery = typeof query === "string" ? query : "";
        if (!normalizedQuery.trim() || normalizedQuery.length > 4000 || typeof repoDetails?.owner !== "string" || typeof repoDetails?.repo !== "string" || !parseRepositoryInput(`${repoDetails.owner}/${repoDetails.repo}`) || (action !== undefined && !["chat", "summary", "similar"].includes(action))) {
            return NextResponse.json({ error: "A question and repository are required." }, { status: 400 });
        }
        const entitlement = await getUserEntitlement(userId);
        const premium = Boolean(userId && entitlement.expiresAt);
        const selectedAction: RepositoryChatAction = action || "chat";
        const providerKey = premium ? process.env.OPENAI_API_KEY : process.env.GEMINI_API_KEY;
        if (selectedAction !== "similar" && (!providerKey || providerKey.startsWith("your_"))) {
            return NextResponse.json({ error: `${premium ? "OPENAI_API_KEY" : "GEMINI_API_KEY"} is not configured on the server.` }, { status: 503 });
        }

        const usage = await getToolBudgetUsage("repo", audience, actorId);
        if (!userId && usage.remaining <= 0) return NextResponse.json({ error: "Anonymous chat limit reached. Sign in to continue.", code: "ANON_USAGE_LIMIT_EXCEEDED" }, { status: 429 });

        const userAgent = req.headers.get("user-agent") ?? "";
        const country = req.headers.get("x-vercel-ip-country") ?? "Unknown";
        const device = /mobile/i.test(userAgent) ? "mobile" : "desktop";
        if (userId) {
            await trackAuthenticatedQueryEvent(userId, {
                anonId: validAnonCookie ? `anon_${validAnonCookie}` : undefined,
                country,
                device,
                userAgent,
            });
        } else {
            // actorId is an anon_-prefixed hash for unauthenticated visitors
            await trackEvent(actorId, "query", { country, device, userAgent });
        }

        const owner = typeof repoDetails?.owner === "string" ? repoDetails.owner : undefined;
        const repo = typeof repoDetails?.repo === "string" ? repoDetails.repo : undefined;
        const queryPreview = normalizedQuery ? normalizedQuery.slice(0, 160) : undefined;

        const safeRunId = typeof runId === "string" && runId.trim() ? runId.trim() : null;
        if (safeRunId) {
            const canWrite = await prisma.chatRun.findFirst({
                where: { id: safeRunId, actorId },
                select: { id: true },
            });
            if (!canWrite) {
                return NextResponse.json({ error: "Invalid runId" }, { status: 403 });
            }
        }
        const dailyAllowance = userId ? await consumeDailyQuery(userId, entitlement.dailyQueryLimit, premium && selectedAction !== "similar", entitlement.premiumDailyQueryLimit, premium ? "openai" : "gemini", "repo") : "ok";
        if (dailyAllowance !== "ok") {
            return NextResponse.json({ error: dailyAllowance === "nebius" ? `Premium model limit reached (${entitlement.premiumDailyQueryLimit} per day). Try again tomorrow.` : "Daily query limit reached. Try again tomorrow or upgrade your plan.", code: dailyAllowance === "nebius" ? "NEBIUS_DAILY_LIMIT" : "DAILY_QUERY_LIMIT" }, { status: 429 });
        }
        if (!userId) await consumeToolBudgetUsage("repo", audience, actorId, 1);

        const stream = new ReadableStream({
            async start(controller) {
                const safeEnqueue = (payload: string) => {
                    try {
                        controller.enqueue(encoder.encode(payload));
                    } catch {
                        // If client disconnects, enqueue can throw. We still keep generating and persisting.
                    }
                };

                try {
                    let contentText = "";
                    let lastPersistAt = 0;
                    const persistEveryMs = 400;

                    const generator = repositoryChatStream({ owner: repoDetails.owner, repo: repoDetails.repo, question: normalizedQuery, action: selectedAction, premium, actorId, accessToken: session?.accessToken, history: Array.isArray(history) ? history : [] });

                    for await (const chunk of generator) {
                        if (chunk.type === "content") {
                            if (!contentText && chunk.text) {
                                contentText = chunk.text.trimStart();
                            } else {
                                contentText += chunk.text;
                            }
                            if (safeRunId) {
                                const now = Date.now();
                                if (now - lastPersistAt >= persistEveryMs) {
                                    lastPersistAt = now;
                                    await prisma.chatRun.update({
                                        where: { id: safeRunId },
                                        data: { partialText: contentText, status: "RUNNING" },
                                    });
                                }
                            }
                        } else if (chunk.type === "complete") {
                            if (safeRunId) {
                                await prisma.chatRun.update({
                                    where: { id: safeRunId },
                                    data: { partialText: contentText, finalText: contentText, status: "COMPLETED" },
                                });
                            }
                        }
                        // Serialize chunk to JSON and add newline for framing
                        const data = JSON.stringify(chunk) + "\n";
                        safeEnqueue(data);
                    }
                    controller.close();
                } catch (error: unknown) {
                    console.error("Repo chat stream generation error:", {
                        owner,
                        repo,
                        queryPreview,
                        error,
                    });
                    if (safeRunId) {
                        await prisma.chatRun.update({
                            where: { id: safeRunId },
                            data: {
                                status: "FAILED",
                                errorMessage: getErrorMessage(error, "An error occurred during streaming."),
                            },
                        });
                    }
                    const errorObj: StreamUpdate = {
                        type: "error",
                        message: getErrorMessage(error, "An error occurred during streaming."),
                        code: getErrorCode(error),
                    };
                    safeEnqueue(JSON.stringify(errorObj) + "\n");
                    controller.close();
                }
            }
        });

        const response = new NextResponse(stream, {
            headers: {
                "Content-Type": "text/event-stream",
                "Cache-Control": "no-cache",
                "Connection": "keep-alive",
                "X-Accel-Buffering": "no", // Prevent buffering by Vercel/Nginx
            },
        });
        if (anonCookieIdToSet) {
            response.cookies.set({
                name: ANON_COOKIE_NAME,
                value: anonCookieIdToSet,
                httpOnly: true,
                sameSite: "lax",
                path: "/",
                secure: process.env.NODE_ENV === "production",
                maxAge: 60 * 60 * 24 * 365,
            });
        }
        return response;
    } catch (error: unknown) {
        console.error("Repo chat API route error:", {
            path: req.nextUrl.pathname,
            error,
        });
        return new Response(
            JSON.stringify({ error: getErrorMessage(error, "An unexpected error occurred.") }),
            { status: 500 }
        );
    }
}
