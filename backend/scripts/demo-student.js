import "dotenv/config";
import { assertDemoDatabaseTarget, DEMO_STUDENT, provisionDemoStudent, removeDemoStudent } from "../src/shared/services/demo-student-provisioning.service.js";

const [action, ...extraArguments] = process.argv.slice(2);
if (!["provision", "remove"].includes(action) || extraArguments.length) {
	throw new Error("Usage: npm run demo:student:provision | npm run demo:student:remove");
}

const databaseUrl = process.env.DATABASE_POOL_URL || process.env.DATABASE_URL;
const target = assertDemoDatabaseTarget({
	databaseUrl,
	environment: process.env.MMMS_DEMO_ENV,
	expectedDatabaseName: process.env.MMMS_DEMO_DATABASE_NAME,
	confirmedTarget: process.env.MMMS_DEMO_TARGET_CONFIRMATION,
});

const { prisma } = await import("../src/config/database.js");
try {
	if (action === "provision") {
		const result = await provisionDemoStudent({
			db: prisma,
			lecturerStaffNumber: process.env.MMMS_DEMO_LECTURER_STAFF_NUMBER,
			initialPassword: process.env.MMMS_DEMO_STUDENT_PASSWORD,
		});
		console.log(`Provisioned ${result.student.studentNumber} (${result.student.email}) in ${target.host}/${target.databaseName}.`);
		console.log(`Class attendance: ${result.classAttendance.attended}/${result.classAttendance.applicable} (${result.classAttendance.percentage}%).`);
		console.log("CAT and exam attendance are present; synthetic attendance has locationVerified=false.");
	} else {
		const result = await removeDemoStudent({ db: prisma });
		console.log(`Removed ${result.removedStudentNumber} and ${result.removedReports} demo report(s) from ${target.host}/${target.databaseName}.`);
	}
} catch (error) {
	const message = error instanceof Error ? error.message.replace(/postgres(?:ql)?:\/\/\S+/gi, "<REDACTED>") : "Unknown demo provisioning error";
	console.error(message);
	process.exitCode = 1;
} finally {
	await prisma.$disconnect();
}
