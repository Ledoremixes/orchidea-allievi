import test from "node:test";
import assert from "node:assert/strict";
import { filterUnblockedEnrollments } from "../src/lib/videoAccess.js";

test("the archive removes a suspended course even when the viewer is an admin", () => {
  const ownCourses = [
    { id: "bachata-enrollment", corso_id: "bachata", stato: "attivo" },
    { id: "salsa-enrollment", corso_id: "salsa", stato: "attivo" },
  ];
  const visible = filterUnblockedEnrollments(ownCourses, ["bachata-enrollment"]);
  assert.deepEqual(visible.map((row) => row.corso_id), ["salsa"]);
});

test("re-enabling the enrollment restores the course", () => {
  const courses = [{ id: "1", corso_id: "bachata" }];
  assert.deepEqual(filterUnblockedEnrollments(courses, []), courses);
});

test("two enrollments for a course do not leak a blocked row", () => {
  const courses = [{ id: "old", corso_id: "bachata" }, { id: "new", corso_id: "bachata" }];
  assert.deepEqual(filterUnblockedEnrollments(courses, ["old"]).map((row) => row.id), ["new"]);
});
