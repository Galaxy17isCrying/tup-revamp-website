import assert from "node:assert/strict";
import test from "node:test";
import { resolveStudentLoginDestination } from "../frontend/src/student-login-redirect.mjs";

test("student login returns to a selected campus book reservation", () => {
  assert.equal(
    resolveStudentLoginDestination("?next=%2Flibrary.html%3Freserve%3D27"),
    "/library.html?reserve=27",
  );
});

test("student login returns to the selected book details with its safe action", () => {
  assert.equal(
    resolveStudentLoginDestination("?next=%2Flibrary-book.html%3Fsource%3Dopenlibrary%26id%3DOL123W%26save%3D1"),
    "/library-book.html?source=openlibrary&id=OL123W&save=1",
  );
  assert.equal(
    resolveStudentLoginDestination("?next=%2Flibrary-book.html%3Fsource%3Dcampus%26id%3D27%26rent%3D1"),
    "/library-book.html?source=campus&id=27&rent=1",
  );
});

test("student login allows only the intended local return destinations", () => {
  assert.equal(resolveStudentLoginDestination("?next=%2Flibrary.html"), "/library.html");
  assert.equal(resolveStudentLoginDestination("?next=https%3A%2F%2Fevil.example"), "/portal.html");
  assert.equal(resolveStudentLoginDestination("?next=%2Flibrary.html%3Freserve%3Dabc"), "/portal.html");
  assert.equal(
    resolveStudentLoginDestination("?next=%2Flibrary-book.html%3Fsource%3Dcampus%26id%3D27%26rent%3Dhttps%3A%2F%2Fevil.example"),
    "/portal.html",
  );
});
