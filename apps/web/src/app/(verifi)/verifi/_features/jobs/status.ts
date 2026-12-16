// VeriFi job statuses (section 6.1) to the old app's badge strings.
const STATUS: Record<string, string> = {
  ASSIGNED: "statusBadge.assigned",
  IN_PROGRESS: "statusBadge.inProgress",
  RETAKE_REQUIRED: "statusBadge.retakeRequired",
  APPROVED: "statusBadge.approved",
};

export const statusKey = (status: string) => STATUS[status] ?? "status.unknown";
