import { afterEach, expect, it, vi } from "vitest";
import { cleanup, renderHook, waitFor, act } from "@testing-library/react";
const state = vi.hoisted(() => ({ uid: "alice", getDocs: vi.fn(), callable: vi.fn(), snapshot: null }));
vi.mock("../firebase", () => ({ app: null, auth: null, db: {} }));
vi.mock("../session", () => ({ useSession: () => ({ user: state.uid ? { uid: state.uid } : null }) }));
vi.mock("firebase/functions", () => ({ getFunctions: vi.fn(), connectFunctionsEmulator: vi.fn(), httpsCallable: () => state.callable }));
vi.mock("firebase/firestore", () => ({
  collection: (_, name) => name, doc: (_, collection, id) => ({ collection, id }),
  documentId: () => "__name__", where: (...args) => ({ where: args }), orderBy: (...args) => ({ orderBy: args }),
  limit: (n) => ({ limit: n }), startAfter: (cursor) => ({ cursor }), query: (...args) => args,
  getDocs: (...args) => state.getDocs(...args),
  onSnapshot: (_, callback) => { state.snapshot = callback; return () => {}; },
}));
vi.mock("uploadthing/client", () => ({ genUploader: vi.fn() }));
import { jobListConstraints, normalizeJobSearch, useJobsList, useJobDocument, jobError } from "./jobsApi";
afterEach(() => { cleanup(); state.uid = "alice"; vi.clearAllMocks(); });
it("normalizes city and title search and scopes private lists to the authenticated owner", () => {
  expect(normalizeJobSearch("  SolAPur  ")).toBe("solapur");
  expect(jobListConstraints("public", null, { location: " SoLAPur ", search: " ReAct " })).toContainEqual({ where: ["locationSearch", "==", "solapur"] });
  expect(jobListConstraints("public", null, { search: " ReAct " })).toContainEqual({ where: ["titleSearch", ">=", "react"] });
  expect(jobListConstraints("received", "alice", {}, "job1")).toContainEqual({ where: ["employerId", "==", "alice"] });
  expect(() => jobListConstraints("received", null)).toThrow(/Sign in/);
});
it("uses server cursors and clears the previous account's list immediately on account change", async () => {
  const rows = Array.from({ length: 21 }, (_, i) => ({ id: `app${i}`, data: () => ({ applicantId: "alice" }) }));
  state.getDocs.mockResolvedValueOnce({ docs: rows });
  const hook = renderHook(() => useJobsList({ scope: "applications" }));
  await waitFor(() => expect(hook.result.current.items).toHaveLength(20));
  expect(hook.result.current.hasNext).toBe(true);
  state.getDocs.mockResolvedValueOnce({ docs: [] });
  act(() => hook.result.current.next());
  await waitFor(() => expect(hook.result.current.loading).toBe(false));
  expect(state.getDocs.mock.calls[1][0]).toContainEqual({ cursor: rows[19] });
  state.uid = "bob";
  state.getDocs.mockImplementation(() => new Promise(() => {}));
  hook.rerender();
  expect(hook.result.current.items).toEqual([]);
  expect(hook.result.current.page).toBe(1);
});
it("does not carry a private document into the next signed-in account", async () => {
  const hook = renderHook(() => useJobDocument("jobApplicantProfiles", state.uid));
  act(() => state.snapshot({ id: "alice", exists: () => true, data: () => ({ fullName: "Private Alice" }) }));
  expect(hook.result.current.item.fullName).toBe("Private Alice");
  state.uid = "bob"; hook.rerender();
  expect(hook.result.current.item).toBeNull();
});
it("reports a quota failure without implying an empty jobs directory", () => {
  expect(jobError({ code: "resource-exhausted" })).toMatch(/usage limit/);
});
