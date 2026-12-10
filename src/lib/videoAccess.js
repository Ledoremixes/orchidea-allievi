// Apply video suspensions by enrollment ID, regardless of elevated admin permissions.
// A user who is also an admin must see the same lesson archive as a student.
export function filterUnblockedEnrollments(enrollments = [], suspendedEnrollmentIds = []) {
  const blocked = new Set(suspendedEnrollmentIds);
  return enrollments.filter((enrollment) => enrollment?.id && !blocked.has(enrollment.id));
}

/**
 * Return course IDs for which the student has enrollments but no enrollment
 * currently allowed to watch lessons. These courses stay visible in the
 * archive navigation so that a suspended member sees the payment notice.
 */
export function getFullySuspendedCourseIds(candidateEnrollments = [], allowedEnrollments = []) {
  const availableCourses = new Set(allowedEnrollments.map((row) => row?.corso_id).filter(Boolean));
  return [...new Set(
    candidateEnrollments
      .map((row) => row?.corso_id)
      .filter((courseId) => courseId && !availableCourses.has(courseId))
  )];
}
