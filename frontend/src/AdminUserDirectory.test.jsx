import { it, expect, vi, afterEach, beforeEach } from "vitest";
import {
  render,
  screen,
  fireEvent,
  cleanup,
  act,
} from "@testing-library/react";
const fake = vi.hoisted(() => ({
  callback: null,
  error: null,
  stop: vi.fn(),
  session: { admin: true, user: { uid: "operator" } },
}));
vi.mock("./session", () => ({ useSession: () => fake.session }));
vi.mock("./firebase", () => ({ db: {} }));
vi.mock("firebase/firestore", () => ({
  collection: vi.fn(),
  onSnapshot: vi.fn((_, options, callback, error) => {
    fake.callback = callback;
    fake.error = error;
    return fake.stop;
  }),
}));
import { AdminUserDirectory, directoryPageNumbers } from "./AdminUserDirectory";
const emit = (rows) =>
  act(() =>
    fake.callback({
      docs: rows.map((r) => ({ id: r.uid, data: () => r })),
      metadata: { fromCache: false },
    }),
  );
beforeEach(() => {
  fake.session = { admin: true, user: { uid: "operator" } };
  fake.stop.mockClear();
  fake.callback = null;
});
afterEach(cleanup);
it("keeps first three, neighboring and last three pages without duplicates", () => {
  expect(directoryPageNumbers(16, 96)).toEqual([
    1,
    2,
    3,
    "gap-3",
    15,
    16,
    17,
    "gap-17",
    94,
    95,
    96,
  ]);
  expect(directoryPageNumbers(1, 96)).toEqual([1, 2, 3, "gap-3", 94, 95, 96]);
  expect(directoryPageNumbers(96, 96)).toEqual([1, 2, 3, "gap-3", 94, 95, 96]);
  expect(directoryPageNumbers(4, 8)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  expect(directoryPageNumbers(1, 1)).toEqual([1]);
});
it("jumps between pages, updates the current page and resets pagination on search", () => {
  render(<AdminUserDirectory selectUser={() => {}} />);
  emit(
    Array.from({ length: 2874 }, (_, i) => ({
      uid: `user${i}`,
      fullName: `Student ${String(i).padStart(4, "0")}`,
    })),
  );
  expect(screen.getByRole("button", { name: "Previous" }).disabled).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Go to page 96" }));
  expect(
    screen
      .getByRole("button", { name: "Go to page 96" })
      .getAttribute("aria-current"),
  ).toBe("page");
  expect(screen.getByRole("button", { name: "Next" }).disabled).toBe(true);
  expect(screen.getByText("Student 2873")).toBeTruthy();
  expect(screen.queryByText("Student 0000")).toBeNull();
  expect(screen.getByText("Showing 2851–2874 of 2,874 accounts")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Previous" }));
  expect(
    screen
      .getByRole("button", { name: "Go to page 95" })
      .getAttribute("aria-current"),
  ).toBe("page");
  fireEvent.change(screen.getByRole("searchbox"), {
    target: { value: "Student 0000" },
  });
  expect(screen.getByText("Student 0000")).toBeTruthy();
  expect(
    screen.queryByRole("navigation", { name: "User directory pages" }),
  ).toBeNull();
});
it("updates names and exact synced count from live snapshots and searches", () => {
  render(<AdminUserDirectory selectUser={() => {}} />);
  emit([
    { uid: "u1", fullName: "Alice Patil" },
    { uid: "u2", fullName: "Rohan Jadhav" },
  ]);
  expect(screen.getByText("2")).toBeTruthy();
  expect(screen.getByText("Alice Patil")).toBeTruthy();
  fireEvent.change(screen.getByRole("searchbox"), {
    target: { value: "jadhav" },
  });
  expect(screen.queryByText("Alice Patil")).toBeNull();
  expect(screen.getByText("Rohan Jadhav")).toBeTruthy();
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "" } });
  emit([{ uid: "u1", fullName: "Alice Updated" }]);
  expect(screen.getByText("Alice Updated")).toBeTruthy();
  expect(screen.queryByText("Rohan Jadhav")).toBeNull();
});
it("selects an exact UID for access tools", () => {
  const select = vi.fn();
  render(<AdminUserDirectory selectUser={select} />);
  emit([{ uid: "u1", fullName: "Alice" }]);
  fireEvent.click(screen.getByRole("link", { name: "Select account" }));
  expect(select).toHaveBeenCalledWith("u1");
});
it("displays imported IDs without the prefix while selecting the stored UID", () => {
  const select = vi.fn();
  render(<AdminUserDirectory selectUser={select} />);
  emit([{ uid: "import_abc123", fullName: "Imported Student" }]);
  expect(screen.getByText("abc123")).toBeTruthy();
  expect(screen.queryByText("import_abc123")).toBeNull();
  for (const value of ["abc123", "import_abc123"]) {
    fireEvent.change(screen.getByRole("searchbox"), { target: { value } });
    expect(screen.getByText("Imported Student")).toBeTruthy();
  }
  fireEvent.click(screen.getByRole("link", { name: "Select account" }));
  expect(select).toHaveBeenCalledWith("import_abc123");
});
it("clears names when listener access fails", () => {
  render(<AdminUserDirectory selectUser={() => {}} />);
  emit([{ uid: "u1", fullName: "Alice" }]);
  act(() => fake.error());
  expect(screen.queryByText("Alice")).toBeNull();
  expect(screen.getByRole("alert")).toBeTruthy();
});
it("disconnects the listener and clears rows when admin access is lost", () => {
  const r = render(<AdminUserDirectory selectUser={() => {}} />);
  emit([{ uid: "u1", fullName: "Alice" }]);
  fake.session = { admin: false, user: { uid: "other" } };
  r.rerender(<AdminUserDirectory selectUser={() => {}} />);
  expect(screen.queryByText("Alice")).toBeNull();
  expect(fake.stop).toHaveBeenCalled();
});
