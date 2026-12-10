// Isolated emulator project: never clears platform test fixtures or production.
import { readFile } from "node:fs/promises";
import { initializeTestEnvironment, assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import { collection, doc, getDoc, getDocs, query, where, orderBy, limit, setDoc, updateDoc, deleteDoc, Timestamp } from "firebase/firestore";
const [emulatorHost, emulatorPort] = (process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8180").split(":");
if (!["127.0.0.1", "localhost"].includes(emulatorHost)) throw new Error("Rules tests require a local emulator.");
const env = await initializeTestEnvironment({
  projectId: "demo-codovate-jobs-rules",
  firestore: { host: emulatorHost, port: Number(emulatorPort), rules: await readFile(new URL("../firestore.rules", import.meta.url), "utf8") },
});
let checked = 0;
const pass = async (action) => { await assertSucceeds(action); checked++; };
const fail = async (action) => { await assertFails(action); checked++; };
try {
  await env.clearFirestore();
  const guest = env.unauthenticatedContext().firestore();
  const alice = env.authenticatedContext("alice").firestore();
  const bob = env.authenticatedContext("bob").firestore();
  const employer = env.authenticatedContext("employer").firestore();
  const otherEmployer = env.authenticatedContext("other-employer").firestore();
  const admin = env.authenticatedContext("operator", { admin: true }).firestore();
  const createdAt = Timestamp.fromDate(new Date("2026-12-10T00:00:00Z"));
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    const fixtures = [
      ["jobEmployerProfiles/employer", { uid: "employer", companyName: "Codovate Test Employer" }],
      ["jobApplicantProfiles/alice", { uid: "alice", fullName: "ALICE TEST" }],
      ["jobPosts/public-job", { ownerId: "employer", status: "published", createdAt }],
      ["jobPosts/draft-job", { ownerId: "employer", status: "draft", createdAt }],
      ["jobPosts/archived-job", { ownerId: "employer", status: "archived", createdAt }],
      ["jobApplications/alice_public-job", { applicantId: "alice", employerId: "employer", jobId: "public-job", resumeId: "resume-one", status: "submitted", createdAt }],
      ["jobResumes/resume-one", { ownerId: "alice", assetId: "asset-one", fileName: "alice.pdf", fileKey: "private-key", contentType: "application/pdf", createdAt }],
      ["jobUploadAssets/asset-one", { ownerId: "alice", kind: "resume", key: "private-key" }],
      ["jobRateLimits/alice", { count: 1 }],
      ["jobBookmarks/alice_public-job", { applicantId: "alice", jobId: "public-job", createdAt }],
    ];
    for (const [path, data] of fixtures) await setDoc(doc(db, path), data);
  });

  await pass(getDoc(doc(guest, "jobPosts/public-job")));
  await pass(getDocs(query(collection(guest, "jobPosts"), where("status", "==", "published"), orderBy("createdAt", "desc"), limit(12))));
  await fail(getDocs(collection(guest, "jobPosts")));
  for (const id of ["draft-job", "archived-job"]) {
    await pass(getDoc(doc(employer, "jobPosts", id)));
    await pass(getDoc(doc(admin, "jobPosts", id)));
    await fail(getDoc(doc(guest, "jobPosts", id)));
    await fail(getDoc(doc(otherEmployer, "jobPosts", id)));
    await fail(getDoc(doc(alice, "jobPosts", id)));
  }
  await pass(getDocs(query(collection(employer, "jobPosts"), where("ownerId", "==", "employer"), orderBy("createdAt", "desc"), limit(12))));
  await fail(getDocs(query(collection(otherEmployer, "jobPosts"), where("ownerId", "==", "employer"), orderBy("createdAt", "desc"), limit(12))));

  await pass(getDoc(doc(employer, "jobEmployerProfiles/employer")));
  await pass(getDoc(doc(alice, "jobApplicantProfiles/alice")));
  await fail(getDoc(doc(guest, "jobEmployerProfiles/employer")));
  await fail(getDoc(doc(alice, "jobEmployerProfiles/employer")));
  await fail(getDoc(doc(employer, "jobApplicantProfiles/alice")));
  await fail(getDoc(doc(bob, "jobApplicantProfiles/alice")));
  await fail(getDocs(collection(alice, "jobApplicantProfiles")));

  for (const reader of [alice, employer, admin]) await pass(getDoc(doc(reader, "jobApplications/alice_public-job")));
  for (const reader of [guest, bob, otherEmployer]) await fail(getDoc(doc(reader, "jobApplications/alice_public-job")));
  await pass(getDocs(query(collection(alice, "jobApplications"), where("applicantId", "==", "alice"), orderBy("createdAt", "desc"), limit(12))));
  await pass(getDocs(query(collection(employer, "jobApplications"), where("employerId", "==", "employer"), orderBy("createdAt", "desc"), limit(12))));
  await pass(getDocs(query(collection(employer, "jobApplications"), where("employerId", "==", "employer"), where("jobId", "==", "public-job"), orderBy("createdAt", "desc"), limit(12))));
  await fail(getDocs(collection(employer, "jobApplications")));

  await pass(getDoc(doc(alice, "jobResumes/resume-one")));
  for (const reader of [guest, employer, bob]) await fail(getDoc(doc(reader, "jobResumes/resume-one")));
  for (const reader of [guest, alice, employer, admin]) {
    await fail(getDoc(doc(reader, "jobUploadAssets/asset-one")));
    await fail(getDoc(doc(reader, "jobRateLimits/alice")));
  }
  await pass(getDocs(query(collection(alice, "jobBookmarks"), where("applicantId", "==", "alice"), orderBy("createdAt", "desc"), limit(12))));
  await pass(getDoc(doc(alice, "jobBookmarks/alice_missing-job")));
  await fail(getDoc(doc(bob, "jobBookmarks/alice_missing-job")));
  await fail(getDoc(doc(employer, "jobBookmarks/alice_public-job")));
  await fail(getDoc(doc(bob, "jobBookmarks/alice_public-job")));

  const paths = ["jobEmployerProfiles/employer", "jobApplicantProfiles/alice", "jobPosts/public-job", "jobApplications/alice_public-job", "jobResumes/resume-one", "jobUploadAssets/asset-one", "jobRateLimits/alice", "jobBookmarks/alice_public-job"];
  for (const db of [alice, employer, admin]) for (const path of paths) {
    await fail(updateDoc(doc(db, path), { status: "published" }));
    await fail(deleteDoc(doc(db, path)));
  }
  for (const db of [alice, employer, admin]) for (const path of paths)
    await fail(setDoc(doc(db, path.split("/")[0], "forged-row"), { applicantId: "alice", ownerId: "employer", status: "published" }));
  console.log(`Jobs portal rules passed: ${checked} authorization checks.`);
} finally {
  await env.cleanup();
}
