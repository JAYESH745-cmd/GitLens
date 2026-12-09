/** Optional public GitHub repository for this installation. */
export function getProjectRepositoryUrl(): string | null {
    const value = (process.env.NEXT_PUBLIC_GITHUB_REPOSITORY_URL || "").trim().replace(/\/$/, "");
    return /^https:\/\/github\.com\/[a-zA-Z0-9-]+\/[a-zA-Z0-9_.-]+$/.test(value) ? value : null;
}
