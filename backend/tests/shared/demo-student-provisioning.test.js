import test from "node:test";
import assert from "node:assert/strict";

process.env.NODE_ENV = "test";
process.env.DATABASE_URL ??= "postgresql://test:test@localhost:5432/test?schema=public";
process.env.JWT_SECRET ??= "demo-provision-test-secret-with-at-least-32-characters";

const { assertDemoDatabaseTarget, buildDemoStudentPlan, DEMO_STUDENT } = await import("../../src/shared/services/demo-student-provisioning.service.js");

test("demo provisioning rejects production and unmarked databases", () => {
	for (const databaseName of ["missing_marks", "missing_marks_prod"]) {
		assert.throws(() => assertDemoDatabaseTarget({
			databaseUrl: `postgresql://demo:secret@db.example.test/${databaseName}`,
			environment: "production",
			expectedDatabaseName: databaseName,
			confirmedTarget: `db.example.test/${databaseName}`,
		}), /non-production demo\/staging\/test database/);
	}
});

test("demo provisioning requires explicit staging target confirmation", () => {
	assert.throws(() => assertDemoDatabaseTarget({
		databaseUrl: "postgresql://demo:secret@db.example.test/mmms_demo",
		environment: "staging",
		expectedDatabaseName: "mmms_demo",
		confirmedTarget: "",
	}), /explicit database target confirmation/);

	assert.deepEqual(assertDemoDatabaseTarget({
		databaseUrl: "postgresql://demo:secret@db.example.test/mmms_demo",
		environment: "staging",
		expectedDatabaseName: "mmms_demo",
		confirmedTarget: "db.example.test/mmms_demo",
	}), { host: "db.example.test", databaseName: "mmms_demo" });
});

test("demo plan creates synthetic identity and complete class, CAT, and exam attendance", () => {
	const plan = buildDemoStudentPlan(new Date("2026-11-30T12:00:00.000Z"));

	assert.equal(DEMO_STUDENT.displayName, "MMMS DEMO STUDENT");
	assert.equal(DEMO_STUDENT.studentNumber, "MD37/99999/26");
	assert.equal(plan.academicYear, "2026/27");
	assert.equal(plan.classSessions.length, 5);
	assert.equal(plan.classSessions.filter(({ attended }) => attended).length, 5);
	assert.equal(plan.classAttendancePercentage, 100);
	assert.equal(plan.assessmentSessions.CAT.attended, true);
	assert.equal(plan.assessmentSessions.EXAM.attended, true);
	assert.equal(plan.attendanceLocationVerified, false);
});
