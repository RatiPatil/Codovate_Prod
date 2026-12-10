// Operator diagnostics only. Never serializes credentials or the complete error object.
export function communityCountError(error, stage) {
  const code = error?.code ?? "unknown";
  const quota = code === 8 || code === "8" ||
    /resource.exhausted|quota.exceeded|too.many.requests/i.test(`${code} ${error?.message || ""}`);
  return {
    project: "codovate-dev",
    stage,
    code,
    message: error?.message || "Community count update failed.",
    guidance: quota
      ? "A Google service rejected the request because a quota or rate limit was reached. Check the failing service's usage, quotas and billing in Firebase/Google Cloud. Daily limits require a quota reset or an approved plan/quota change; transient rate limits require waiting before retrying. Refreshing or redeploying the website cannot fix this."
      : "Resolve the reported service error, then rerun the count publisher. A successful write prints 'Public aggregate published'.",
  };
}
