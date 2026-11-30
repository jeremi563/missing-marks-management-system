import test from "node:test";
import assert from "node:assert/strict";
import { getReportAttendanceRequirements, getReportAttendanceReview } from "../../src/shared/services/report-attendance-eligibility.service.js";

function eligibleDemoDb(attendedClassSessions) {
	return {
		assessment: {
			findMany: async () => ["CAT", "EXAM"].map((type) => ({
				id: `demo-${type.toLowerCase()}`,
				code: `MMMS-DEMO-${type}`,
				name: `MMMS Demo ${type}`,
				type,
				attendanceRecords: [],
				sessions: [{ records: [{ status: "PRESENT" }] }],
			})),
		},
		attendanceSession: {
			findMany: async () => Array.from({ length: 5 }, (_, index) => ({
				id: `demo-class-${index + 1}`,
				records: index < attendedClassSessions ? [{ status: "PRESENT" }] : [],
			})),
		},
		systemSetting: {
			findUnique: async () => ({ value: 80 }),
		},
	};
}

const demoReport = {
	courseUnitId: "demo-unit",
	studentProfileId: "demo-student",
	academicPeriod: { academicYear: "2026/27" },
};

test("the normal report eligibility gate accepts the demo attendance at the 80% threshold", async () => {
	const review = await getReportAttendanceReview(eligibleDemoDb(4), demoReport);
	const requirements = getReportAttendanceRequirements(review);

	assert.equal(review.classAttendance.attendedSessions, 4);
	assert.equal(review.classAttendance.applicableSessions, 5);
	assert.equal(review.classAttendance.percentage, 80);
	assert.ok(requirements.every(({ met }) => met));
});

test("the normal report eligibility gate rejects demo attendance below 80%", async () => {
	const review = await getReportAttendanceReview(eligibleDemoDb(3), demoReport);
	const requirements = getReportAttendanceRequirements(review);

	assert.equal(review.classAttendance.percentage, 60);
	assert.equal(requirements.find(({ path }) => path === "classAttendance").met, false);
	assert.equal(requirements.find(({ path }) => path === "catAttendance").met, true);
	assert.equal(requirements.find(({ path }) => path === "examAttendance").met, true);
});
