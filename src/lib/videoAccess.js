// Apply video suspensions by enrollment ID, regardless of elevated admin permissions.
// A user who is also an admin must see the same lesson archive as a student.
export function filterUnblockedEnrollments(enrollments = [], suspendedEnrollmentIds = []) {
  const blocked = new Set(suspendedEnrollmentIds);
  return enrollments.filter((enrollment) => enrollment?.id && !blocked.has(enrollment.id));
}
