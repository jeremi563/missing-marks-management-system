import { academicYearBounds, academicYearForDate, nairobiDateAtStartOfDay } from "../../../shared/academic-year.js";
import { meetsPasswordPolicy } from "../utils/password-policy.js";
import { calculateAttendancePercentage, evaluateConfiguredAttendanceEligibility } from "./eligibility.service.js";
import { loginWithCredentials, changePassword } from "../../modules/auth/auth.service.js";

export const DEMO_STUDENT = Object.freeze({
	displayName: "MMMS DEMO STUDENT",
	email: "mmms-demo-student@example.test",
	studentNumber: "MD37/99999/26",
	department: { code: "MMMS-DEMO", initials: "MD", name: "MMMS Demonstration Department" },
	course: { code: "37", name: "MMMS Demonstration Course" },
	courseUnit: { code: "MMMS-DEMO-SOEN370", name: "MMMS Demonstration Unit (SOEN 370 workflow)" },
});

const DEMO_MANIFEST_ID = "baed7a7c-5845-4db2-9d39-48ceaa66d040";
const DEMO_SCOPE = "mmms-demo-student-v1";

function isDemoDatabaseName(databaseName) {
	return /(?:^|[-_])(demo|staging|test)(?:$|[-_])/i.test(databaseName);
}

export function assertDemoDatabaseTarget({ databaseUrl, environment, expectedDatabaseName, confirmedTarget }) {
	let parsedUrl;
	try {
		parsedUrl = new URL(databaseUrl);
	} catch {
		throw new Error("Demo provisioning requires a valid non-production database URL.");
	}

	if (!["postgres:", "postgresql:"].includes(parsedUrl.protocol) || !parsedUrl.hostname) {
		throw new Error("Demo provisioning requires a valid non-production PostgreSQL database URL.");
	}
	const databaseName = decodeURIComponent(parsedUrl.pathname.replace(/^\/+/, ""));
	if (!["demo", "staging", "test"].includes(environment)
		|| !isDemoDatabaseName(databaseName)
		|| expectedDatabaseName !== databaseName) {
		throw new Error("Demo provisioning is restricted to a named non-production demo/staging/test database.");
	}

	const target = `${parsedUrl.host}/${databaseName}`;
	if (confirmedTarget !== target) {
		throw new Error("Set the explicit database target confirmation to the exact host/database before provisioning.");
	}
	return { host: parsedUrl.host, databaseName };
}

function dateInAcademicYear(startYear, month, day) {
	return nairobiDateAtStartOfDay(`${startYear}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`);
}

export function buildDemoStudentPlan(now = new Date()) {
	const academicYear = academicYearForDate(now);
	const startYear = Number(academicYear.slice(0, 4));
	const bounds = academicYearBounds(academicYear);
	if (!bounds) throw new RangeError("Could not determine the current Nairobi academic-year range.");

	const classSessions = Array.from({ length: 5 }, (_, index) => {
		const startsAt = dateInAcademicYear(startYear, 9, 2 + index);
		return {
			key: `class-${index + 1}`,
			sessionType: "CLASS",
			startsAt,
			endsAt: new Date(startsAt.valueOf() + 60 * 60 * 1000),
			attended: true,
		};
	});
	const assessmentSessions = {
		CAT: {
			key: "cat-1",
			sessionType: "CAT",
			assessmentCode: "MMMS-DEMO-CAT",
			assessmentName: "MMMS Demo CAT",
			startsAt: dateInAcademicYear(startYear, 9, 10),
			attended: true,
		},
		EXAM: {
			key: "exam-1",
			sessionType: "EXAM",
			assessmentCode: "MMMS-DEMO-EXAM",
			assessmentName: "MMMS Demo Examination",
			startsAt: dateInAcademicYear(startYear, 9, 12),
			attended: true,
		},
	};

	return {
		academicYear,
		startYear,
		period: {
			code: `MMMS-DEMO-PERIOD-${startYear}`,
			name: `MMMS Demonstration Academic Period ${academicYear}`,
			startsAt: bounds.startsAt,
			endsAt: bounds.endsAt,
		},
		classSessions,
		assessmentSessions,
		classAttendancePercentage: calculateAttendancePercentage(
			classSessions.filter(({ attended }) => attended).length,
			classSessions.length,
		),
		classSessionsAttended: classSessions.filter(({ attended }) => attended).length,
		classSessionsApplicable: classSessions.length,
		attendanceLocationVerified: false,
	};
}

function emptyManifest() {
	return {
		scope: DEMO_SCOPE,
		ids: {
			departmentId: null,
			courseId: null,
			courseUnitId: null,
			academicPeriodIds: [],
			lecturerAssignmentIds: [],
			rosterId: null,
			userId: null,
			studentProfileId: null,
			enrollmentIds: [],
			assessmentIds: [],
			sessionIds: [],
			attendanceRecordIds: [],
			attendanceHistoryIds: [],
		},
	};
}

async function loadManifest(db) {
	const entry = await db.auditLog.findUnique({ where: { id: DEMO_MANIFEST_ID } });
	if (!entry) return emptyManifest();
	if (entry.action !== "DEMO_STUDENT_PROVISIONED"
		|| entry.entityType !== "MMMS_DEMO_STUDENT"
		|| entry.metadata?.scope !== DEMO_SCOPE) {
		throw new Error("The reserved demo manifest identifier is owned by another record; no data was changed.");
	}
	return entry.metadata;
}

async function saveManifest(tx, manifest) {
	await tx.auditLog.upsert({
		where: { id: DEMO_MANIFEST_ID },
		create: {
			id: DEMO_MANIFEST_ID,
			action: "DEMO_STUDENT_PROVISIONED",
			entityType: "MMMS_DEMO_STUDENT",
			entityId: DEMO_STUDENT.studentNumber,
			metadata: manifest,
		},
		update: { entityId: DEMO_STUDENT.studentNumber, metadata: manifest },
	});
}

function verifyOwned(existing, expected, manifestId, label) {
	if (!manifestId || existing.id !== manifestId) {
		throw new Error(`${label} already exists outside this demo provisioner; review it manually. No existing record was changed.`);
	}
	for (const [key, value] of Object.entries(expected)) {
		if (existing[key] !== value) {
			throw new Error(`${label} does not match the demo manifest. No existing record was changed.`);
		}
	}
}

async function ensureOwned({ model, where, data, expected, manifestId, label }) {
	const existing = await model.findUnique({ where });
	if (existing) {
		verifyOwned(existing, expected, manifestId, label);
		return existing;
	}
	const created = await model.create({ data });
	return created;
}

async function ensureLecturer(tx, staffNumber, courseUnitId, academicYear, manifest) {
	const lecturer = await tx.lecturerProfile.findUnique({
		where: { staffNumber },
		include: { user: { select: { id: true, isActive: true, approvalStatus: true, roles: { include: { role: true } } } } },
	});
	const isActiveLecturer = lecturer?.user?.isActive
		&& lecturer.user.approvalStatus === "APPROVED"
		&& lecturer.user.roles.some(({ role }) => role.name === "lecturer");
	if (!isActiveLecturer) throw new Error("The configured demo lecturer must be an existing active, approved lecturer.");

	const existingAssignment = await tx.courseUnitLecturer.findFirst({
		where: { courseUnitId, academicYear, isActive: true },
	});
	if (existingAssignment) {
		if (existingAssignment.lecturerProfileId !== lecturer.id) {
			throw new Error("The isolated demo course already has a different active lecturer assignment; no assignment was changed.");
		}
		return lecturer;
	}

	const assignment = await tx.courseUnitLecturer.create({
		data: { courseUnitId, lecturerProfileId: lecturer.id, academicYear, isActive: true },
	});
	manifest.ids.lecturerAssignmentIds.push(assignment.id);
	return lecturer;
}

async function ensureRoster(tx, manifest) {
	const existing = await tx.studentRegistrationEligibility.findUnique({
		where: { studentNumber: DEMO_STUDENT.studentNumber },
	});
	if (existing) {
		verifyOwned(existing, {
			studentNumber: DEMO_STUDENT.studentNumber,
			email: DEMO_STUDENT.email,
			fullName: DEMO_STUDENT.displayName,
		}, manifest.ids.rosterId, "Demo student roster entry");
		if (existing.linkedUserId && existing.linkedUserId !== manifest.ids.userId) {
			throw new Error("The demo roster entry is linked to an account outside this provisioner; no data was changed.");
		}
		return existing;
	}
	const entry = await tx.studentRegistrationEligibility.create({
		data: {
			studentNumber: DEMO_STUDENT.studentNumber,
			email: DEMO_STUDENT.email,
			fullName: DEMO_STUDENT.displayName,
		},
	});
	manifest.ids.rosterId = entry.id;
	return entry;
}

async function ensurePeriod(tx, plan, manifest) {
	const existing = await tx.academicPeriod.findUnique({ where: { code: plan.period.code } });
	if (existing) {
		verifyOwned(existing, {
			code: plan.period.code,
			name: plan.period.name,
			academicYear: plan.academicYear,
		}, manifest.ids.academicPeriodIds.includes(existing.id) ? existing.id : null, "Demo academic period");
		return existing;
	}
	const sharedPeriod = await tx.academicPeriod.findUnique({
		where: { academicYear_semester: { academicYear: plan.academicYear, semester: 1 } },
	});
	if (sharedPeriod) return sharedPeriod;
	const period = await tx.academicPeriod.create({
		data: { ...plan.period, academicYear: plan.academicYear, semester: 1 },
	});
	manifest.ids.academicPeriodIds.push(period.id);
	return period;
}

async function ensureEnrollment(tx, studentProfileId, courseUnitId, academicPeriodId, manifest) {
	const where = {
		studentProfileId_courseUnitId_academicPeriodId: { studentProfileId, courseUnitId, academicPeriodId },
	};
	const existing = await tx.unitEnrollment.findUnique({ where });
	if (existing) {
		verifyOwned(existing, { studentProfileId, courseUnitId, academicPeriodId },
			manifest.ids.enrollmentIds.includes(existing.id) ? existing.id : null, "Demo unit enrollment");
		return existing;
	}
	const enrollment = await tx.unitEnrollment.create({ data: { studentProfileId, courseUnitId, academicPeriodId } });
	manifest.ids.enrollmentIds.push(enrollment.id);
	return enrollment;
}

async function ensureAssessment(tx, unit, assessmentPlan, manifest) {
	const existing = await tx.assessment.findFirst({
		where: { courseUnitId: unit.id, code: assessmentPlan.assessmentCode },
	});
	if (existing) {
		verifyOwned(existing, {
			courseUnitId: unit.id,
			code: assessmentPlan.assessmentCode,
			name: assessmentPlan.assessmentName,
			type: assessmentPlan.sessionType,
		}, manifest.ids.assessmentIds.includes(existing.id) ? existing.id : null, "Demo assessment");
		return existing;
	}
	const assessment = await tx.assessment.create({
		data: {
			courseUnitId: unit.id,
			code: assessmentPlan.assessmentCode,
			name: assessmentPlan.assessmentName,
			type: assessmentPlan.sessionType,
			assessmentDate: assessmentPlan.startsAt,
		},
	});
	manifest.ids.assessmentIds.push(assessment.id);
	return assessment;
}

async function ensureSession(tx, { courseUnitId, lecturerProfileId, assessmentId = null, plan }, manifest) {
	const existing = await tx.attendanceSession.findFirst({
		where: { courseUnitId, sessionType: plan.sessionType, startsAt: plan.startsAt, assessmentId },
	});
	if (existing) {
		verifyOwned(existing, {
			courseUnitId,
			lecturerProfileId,
			assessmentId,
			sessionType: plan.sessionType,
			status: "completed",
		}, manifest.ids.sessionIds.includes(existing.id) ? existing.id : null, "Demo attendance session");
		return existing;
	}
	const session = await tx.attendanceSession.create({
		data: {
			courseUnitId,
			lecturerProfileId,
			assessmentId,
			sessionType: plan.sessionType,
			status: "completed",
			startsAt: plan.startsAt,
			endsAt: new Date(plan.startsAt.valueOf() + 60 * 60 * 1000),
			lateGraceMinutes: 10,
		},
	});
	manifest.ids.sessionIds.push(session.id);
	return session;
}

async function ensureAttendance(tx, { session, studentProfileId, courseUnit, plan }, manifest) {
	if (!plan.attended) return;
	const where = { sessionId_studentProfileId: { sessionId: session.id, studentProfileId } };
	const existing = await tx.attendanceRecord.findUnique({ where });
	if (existing) {
		verifyOwned(existing, {
			sessionId: session.id,
			studentProfileId,
			status: "PRESENT",
			locationVerified: false,
		}, manifest.ids.attendanceRecordIds.includes(existing.id) ? existing.id : null, "Demo attendance record");
		return existing;
	}
	const record = await tx.attendanceRecord.create({
		data: {
			sessionId: session.id,
			studentProfileId,
			status: "PRESENT",
			locationVerified: false,
			recordedAt: session.startsAt,
		},
	});
	manifest.ids.attendanceRecordIds.push(record.id);
	const history = await tx.attendanceHistory.create({
		data: {
			attendanceRecordId: record.id,
			studentProfileId,
			courseUnitCode: courseUnit.code,
			courseUnitName: courseUnit.name,
			sessionStartedAt: session.startsAt,
			status: "PRESENT",
			locationVerified: false,
			signedAt: session.startsAt,
		},
	});
	manifest.ids.attendanceHistoryIds.push(history.id);
	return record;
}

export async function provisionDemoStudent({
	db,
	lecturerStaffNumber,
	initialPassword,
	now = new Date(),
	auth = { loginWithCredentials, changePassword },
}) {
	if (!db || !lecturerStaffNumber || !meetsPasswordPolicy(initialPassword)) {
		throw new Error("Provide a database, an existing demo lecturer staff number, and a password meeting the configured policy.");
	}
	const plan = buildDemoStudentPlan(now);
	const prepared = await db.$transaction(async (tx) => {
		await tx.$executeRaw`SELECT pg_advisory_xact_lock(37037003)`;
		const manifest = await loadManifest(tx);
		const existingProfile = await tx.studentProfile.findUnique({
			where: { studentNumber: DEMO_STUDENT.studentNumber },
			include: { user: { include: { roles: { include: { role: true } } } } },
		});
		if (existingProfile && (
			manifest.ids.studentProfileId !== existingProfile.id
			|| manifest.ids.userId !== existingProfile.userId
			|| existingProfile.user.email !== DEMO_STUDENT.email
			|| existingProfile.user.displayName !== DEMO_STUDENT.displayName
		)) {
			throw new Error("The reserved demo student number belongs to an account not created by this provisioner; no data was changed.");
		}
		if (!existingProfile) {
			const [emailOwner, loginIdentifier] = await Promise.all([
				tx.user.findUnique({ where: { email: DEMO_STUDENT.email }, select: { id: true } }),
				tx.accountLoginIdentifier.findUnique({ where: { value: DEMO_STUDENT.studentNumber }, select: { id: true } }),
			]);
			if (emailOwner || loginIdentifier) {
				throw new Error("A reserved demo email or login identifier is already in use; no data was changed.");
			}
		}
		const department = await ensureOwned({
			model: tx.department,
			where: { code: DEMO_STUDENT.department.code },
			data: DEMO_STUDENT.department,
			expected: DEMO_STUDENT.department,
			manifestId: manifest.ids.departmentId,
			label: "Demo department",
		});
		manifest.ids.departmentId = department.id;
		const course = await ensureOwned({
			model: tx.course,
			where: { departmentId_code: { departmentId: department.id, code: DEMO_STUDENT.course.code } },
			data: { departmentId: department.id, ...DEMO_STUDENT.course },
			expected: { departmentId: department.id, ...DEMO_STUDENT.course },
			manifestId: manifest.ids.courseId,
			label: "Demo course",
		});
		manifest.ids.courseId = course.id;
		const unit = await ensureOwned({
			model: tx.courseUnit,
			where: { departmentId_code: { departmentId: department.id, code: DEMO_STUDENT.courseUnit.code } },
			data: { departmentId: department.id, courseId: course.id, ...DEMO_STUDENT.courseUnit },
			expected: { departmentId: department.id, courseId: course.id, ...DEMO_STUDENT.courseUnit },
			manifestId: manifest.ids.courseUnitId,
			label: "Demo course unit",
		});
		manifest.ids.courseUnitId = unit.id;
		const period = await ensurePeriod(tx, plan, manifest);
		const roster = await ensureRoster(tx, manifest);
		const assignment = await ensureLecturer(tx, lecturerStaffNumber, unit.id, plan.academicYear, manifest);
		await saveManifest(tx, manifest);
		return { manifest, unit, period, assignment, roster, existingProfile };
	});

	let studentProfile = prepared.existingProfile;
	const accountCreated = !studentProfile;
	if (!studentProfile) {
		const login = await auth.loginWithCredentials(DEMO_STUDENT.studentNumber, DEMO_STUDENT.studentNumber, db, { accountType: "student" });
		studentProfile = await db.studentProfile.findUnique({
			where: { studentNumber: DEMO_STUDENT.studentNumber },
			include: { user: { include: { roles: { include: { role: true } } } } },
		});
		if (!studentProfile || studentProfile.userId !== login.user.id) {
			throw new Error("The existing student provisioning flow did not create the expected demo student profile.");
		}
	}
	const roles = studentProfile?.user?.roles?.map(({ role }) => role.name) ?? [];
	if (!studentProfile
		|| studentProfile.user?.email !== DEMO_STUDENT.email
		|| studentProfile.user?.displayName !== DEMO_STUDENT.displayName
		|| !roles.includes("student")
		|| roles.some((role) => ["administrator", "lecturer", "cod"].includes(role))) {
		throw new Error("A reserved demo identity does not match the expected student-only account; no existing account was changed.");
	}
	if (studentProfile.user.mustChangePassword) {
		await auth.changePassword(studentProfile.userId, DEMO_STUDENT.studentNumber, initialPassword, db);
	}

	const result = await db.$transaction(async (tx) => {
		await tx.$executeRaw`SELECT pg_advisory_xact_lock(37037003)`;
		const manifest = await loadManifest(tx);
		manifest.ids.userId = studentProfile.userId;
		manifest.ids.studentProfileId = studentProfile.id;
		const unit = await tx.courseUnit.findUnique({ where: { id: prepared.unit.id } });
		if (!unit) throw new Error("The demo course unit disappeared during provisioning; transaction stopped.");
		const enrollment = await ensureEnrollment(
			tx, studentProfile.id, unit.id, prepared.period.id, manifest,
		);
		for (const classPlan of plan.classSessions) {
			const session = await ensureSession(tx, {
				courseUnitId: unit.id,
				lecturerProfileId: prepared.assignment.id,
				plan: classPlan,
			}, manifest);
			await ensureAttendance(tx, { session, studentProfileId: studentProfile.id, courseUnit: unit, plan: classPlan }, manifest);
		}
		for (const assessmentPlan of Object.values(plan.assessmentSessions)) {
			const assessment = await ensureAssessment(tx, unit, assessmentPlan, manifest);
			const session = await ensureSession(tx, {
				courseUnitId: unit.id,
				lecturerProfileId: prepared.assignment.id,
				assessmentId: assessment.id,
				plan: assessmentPlan,
			}, manifest);
			await ensureAttendance(tx, { session, studentProfileId: studentProfile.id, courseUnit: unit, plan: assessmentPlan }, manifest);
		}
		await saveManifest(tx, manifest);
		return { manifest, unit, enrollment };
	});

	return {
		student: { id: studentProfile.id, userId: studentProfile.userId, ...DEMO_STUDENT },
		courseUnitId: result.unit.id,
		academicYear: plan.academicYear,
		academicPeriodId: prepared.period.id,
		lecturerProfileId: prepared.assignment.id,
		accountCreated,
		classAttendance: {
			attended: plan.classSessionsAttended,
			applicable: plan.classSessionsApplicable,
			percentage: (await evaluateConfiguredAttendanceEligibility({
				db,
				attendedSessions: plan.classSessionsAttended,
				applicableSessions: plan.classSessionsApplicable,
			})).percentage,
		},
		assessmentAttendance: { CAT: "PRESENT", EXAM: "PRESENT" },
		syntheticLocationVerified: plan.attendanceLocationVerified,
	};
}

async function assertNoExtraDemoDependents(tx, { reportIds, assessmentIds, sessionIds, recordIds, enrollmentIds, profileId }) {
	const reportChecks = await Promise.all([
		tx.appeal.count({ where: { reportId: { in: reportIds } } }),
		tx.specialCase.count({ where: { reportId: { in: reportIds } } }),
		tx.attendanceDiscrepancy.count({ where: { missingMarkReportId: { in: reportIds } } }),
		tx.markCorrection.count({ where: { reportId: { in: reportIds } } }),
		tx.specialCaseEvidence.count({ where: { reportId: { in: reportIds } } }),
		tx.studentMark.count({ where: { assessmentId: { in: assessmentIds } } }),
		tx.studentMark.count({ where: { unitEnrollmentId: { in: enrollmentIds } } }),
		tx.attendanceCorrection.count({ where: { attendanceRecordId: { in: recordIds } } }),
		tx.attendanceDiscrepancy.count({ where: { attendanceRecordId: { in: recordIds } } }),
		tx.attendanceExcuseRequest.count({ where: { attendanceRecordId: { in: recordIds } } }),
		tx.catSubmission.count({ where: { attendanceRecordId: { in: recordIds } } }),
		tx.examBookletScan.count({ where: { sessionId: { in: sessionIds } } }),
		tx.examBooklet.count({ where: { sessionId: { in: sessionIds } } }),
		tx.studentEnrollmentRequest.count({ where: { studentProfileId: profileId } }),
		tx.attendanceRecord.count({
			where: { sessionId: { in: sessionIds }, studentProfileId: { not: profileId } },
		}),
		tx.attendanceAttempt.count({
			where: { sessionId: { in: sessionIds }, studentProfileId: { not: profileId } },
		}),
		tx.assessmentAttendance.count({
			where: { assessmentId: { in: assessmentIds }, studentProfileId: { not: profileId } },
		}),
	]);
	if (reportChecks.some(Boolean)) {
		throw new Error("Demo cleanup stopped: linked lecturer decisions, evidence, marks, or other dependent records need review first.");
	}
}

export async function removeDemoStudent({ db }) {
	if (!db) throw new Error("A database client is required for demo cleanup.");
	return db.$transaction(async (tx) => {
		await tx.$executeRaw`SELECT pg_advisory_xact_lock(37037003)`;
		const manifest = await loadManifest(tx);
		if (!manifest.ids.departmentId || !manifest.ids.courseUnitId || !manifest.ids.rosterId) {
			throw new Error("No complete MMMS demo provisioning manifest was found; no records were deleted.");
		}
		const [department, unit, roster, profile] = await Promise.all([
			tx.department.findUnique({ where: { id: manifest.ids.departmentId } }),
			tx.courseUnit.findUnique({ where: { id: manifest.ids.courseUnitId } }),
			tx.studentRegistrationEligibility.findUnique({ where: { id: manifest.ids.rosterId } }),
			manifest.ids.studentProfileId
				? tx.studentProfile.findUnique({ where: { id: manifest.ids.studentProfileId } })
				: Promise.resolve(null),
		]);
		const user = manifest.ids.userId
			? await tx.user.findUnique({
				where: { id: manifest.ids.userId },
				include: { roles: { include: { role: true } } },
			})
			: null;
		if (department?.code !== DEMO_STUDENT.department.code
			|| unit?.code !== DEMO_STUDENT.courseUnit.code
			|| roster?.studentNumber !== DEMO_STUDENT.studentNumber
			|| roster?.email !== DEMO_STUDENT.email
			|| roster?.fullName !== DEMO_STUDENT.displayName
			|| (profile && (
				profile.studentNumber !== DEMO_STUDENT.studentNumber
				|| profile.userId !== manifest.ids.userId
				|| roster.linkedUserId !== profile.userId
			))
			|| (user && (
				user.email !== DEMO_STUDENT.email
				|| user.displayName !== DEMO_STUDENT.displayName
				|| !user.roles.some(({ role }) => role.name === "student")
				|| user.roles.some(({ role }) => ["administrator", "lecturer", "cod"].includes(role.name))
			))
			|| (profile && !user)) {
			throw new Error("Demo identity/structure did not match its manifest; no records were deleted.");
		}
		const otherEnrollments = await tx.unitEnrollment.count({
			where: { courseUnitId: unit.id, studentProfileId: { not: profile?.id ?? "" } },
		});
		if (otherEnrollments > 0) throw new Error("Demo unit has other student enrollments; cleanup stopped without deleting anything.");

		const reports = profile
			? await tx.missingMarkReport.findMany({ where: { studentProfileId: profile.id, courseUnitId: unit.id }, select: { id: true } })
			: [];
		const allStudentReports = profile
			? await tx.missingMarkReport.findMany({ where: { studentProfileId: profile.id }, select: { id: true } })
			: [];
		if (allStudentReports.length !== reports.length) {
			throw new Error("Demo cleanup stopped: the demo student has reports outside the isolated demo course unit.");
		}
		const reportIds = reports.map(({ id }) => id);
		const records = profile
			? await tx.attendanceRecord.findMany({ where: { studentProfileId: profile.id, sessionId: { in: manifest.ids.sessionIds } }, select: { id: true } })
			: [];
		const recordIds = records.map(({ id }) => id);
		if (recordIds.some((id) => !manifest.ids.attendanceRecordIds.includes(id))) {
			throw new Error("Demo cleanup stopped: attendance records were found outside the provisioner manifest.");
		}
		const histories = await tx.attendanceHistory.findMany({
			where: { id: { in: manifest.ids.attendanceHistoryIds } },
			select: { id: true, studentProfileId: true },
		});
		if (histories.some(({ studentProfileId }) => studentProfileId !== profile?.id)) {
			throw new Error("Demo cleanup stopped: attendance history ownership does not match the demo student.");
		}
		const enrollmentIds = manifest.ids.enrollmentIds;
		await assertNoExtraDemoDependents(tx, {
			reportIds,
			assessmentIds: manifest.ids.assessmentIds,
			sessionIds: manifest.ids.sessionIds,
			recordIds,
			enrollmentIds,
			profileId: profile?.id ?? "",
		});

		if (reportIds.length) {
			await tx.notificationOutbox.deleteMany({ where: { reportId: { in: reportIds } } });
			await tx.notification.deleteMany({ where: { reportId: { in: reportIds } } });
			await tx.reportEligibility.deleteMany({ where: { reportId: { in: reportIds } } });
			await tx.reportComment.deleteMany({ where: { reportId: { in: reportIds } } });
			await tx.reportAssignment.deleteMany({ where: { reportId: { in: reportIds } } });
			await tx.reportStatusHistory.deleteMany({ where: { reportId: { in: reportIds } } });
			await tx.missingMarkReport.deleteMany({ where: { id: { in: reportIds } } });
		}
		if (recordIds.length) {
			await tx.attendanceHistory.deleteMany({ where: { attendanceRecordId: { in: recordIds } } });
			await tx.attendanceRecord.deleteMany({ where: { id: { in: recordIds } } });
		}
		await tx.attendanceHistory.deleteMany({ where: { id: { in: manifest.ids.attendanceHistoryIds } } });
		await tx.attendanceAttempt.deleteMany({ where: { sessionId: { in: manifest.ids.sessionIds } } });
		await tx.attendanceSession.deleteMany({ where: { id: { in: manifest.ids.sessionIds } } });
		await tx.assessmentAttendance.deleteMany({
			where: { assessmentId: { in: manifest.ids.assessmentIds }, studentProfileId: profile?.id ?? "" },
		});
		await tx.assessment.deleteMany({ where: { id: { in: manifest.ids.assessmentIds } } });
		await tx.unitEnrollment.deleteMany({ where: { id: { in: enrollmentIds } } });
		await tx.studentRegistrationEligibility.deleteMany({
			where: { id: manifest.ids.rosterId, studentNumber: DEMO_STUDENT.studentNumber, email: DEMO_STUDENT.email },
		});
		if (profile) await tx.studentProfile.deleteMany({ where: { id: profile.id, studentNumber: DEMO_STUDENT.studentNumber } });
		if (manifest.ids.userId) {
			await tx.user.deleteMany({ where: { id: manifest.ids.userId, email: DEMO_STUDENT.email, displayName: DEMO_STUDENT.displayName } });
		}
		await tx.courseUnitLecturer.deleteMany({ where: { id: { in: manifest.ids.lecturerAssignmentIds } } });
		await tx.courseUnit.deleteMany({ where: { id: manifest.ids.courseUnitId, code: DEMO_STUDENT.courseUnit.code } });
		await tx.course.deleteMany({ where: { id: manifest.ids.courseId, code: DEMO_STUDENT.course.code } });
		await tx.academicPeriod.deleteMany({ where: { id: { in: manifest.ids.academicPeriodIds } } });
		await tx.department.deleteMany({ where: { id: manifest.ids.departmentId, code: DEMO_STUDENT.department.code } });
		await tx.auditLog.deleteMany({ where: { id: DEMO_MANIFEST_ID, entityType: "MMMS_DEMO_STUDENT", action: "DEMO_STUDENT_PROVISIONED" } });
		return { removedStudentNumber: DEMO_STUDENT.studentNumber, removedReports: reportIds.length };
	});
}
