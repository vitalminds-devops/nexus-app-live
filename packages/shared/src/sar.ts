export const SAR_WRITE_STATUSES = [
  "DISPATCHED",
  "FOC_INSTALLED",
  "ACTIVATED",
  "RESOLVED",
] as const;

export const SAR_SECTIONS = {
  "Service details": [
    "description",
    "other_description",
    "address_from",
    "address_to",
    "service_type",
    "service_activity_status",
    "completion_date",
    "time_started",
    "time_finished",
  ],
  "Service provider": [
    "service_provider_type",
    "service_provider_other_type",
    "field_engineers_name",
    "service_provider_name",
    "location_area",
  ],
  "Test information": [
    "ftp_test",
    "rfc_test",
    "ping_test",
    "ber_test",
    "speed_test",
    "other_test",
    "joint_testing",
    "other_type_test_name",
    "other_type_test_result",
    "ping_test_result",
    "ping_location_ip",
    "latency",
    "errors_found_1",
    "bandwidth_requiments_reached_1",
    "errors_found_2",
    "bandwidth_requiments_reached_2",
  ],
  "Provider port settings": [
    "port_settings",
    "port_location",
    "port_equipment",
    "port_number",
  ],
  "Client port settings": [
    "client_port_setting",
    "client_port_location",
    "client_port_equipment",
    "client_port_number",
  ],
  "Work notes": ["diagnostic_report", "details_of_work_done", "remarks"],
  "Materials and equipment": ["materials_specification_type"],
  Signatories: ["assigned_engineer_name", "client_name", "client_date_signed"],
} as const;

export const SAR_FIELDS = Object.values(SAR_SECTIONS).flat();
export type SarField = (typeof SAR_FIELDS)[number];
export type SarFields = Record<SarField, string>;
export const SAR_LONG_FIELDS: readonly SarField[] = [
  "diagnostic_report",
  "details_of_work_done",
  "remarks",
];
export const SAR_DATE_FIELDS: readonly SarField[] = [
  "completion_date",
  "client_date_signed",
];
export const SAR_TIME_FIELDS: readonly SarField[] = [
  "time_started",
  "time_finished",
];
const PASS_FAIL = ["Pass", "Fail"];
const YES_NO = ["Yes", "No"];
export const SAR_OPTIONS: Partial<Record<SarField, readonly string[]>> = {
  description: [
    "New Installation",
    "Repair",
    "Service Transfer",
    "VAS",
    "Upgrade",
    "Downgrade",
    "Modem Pull-out",
    "Others",
  ],
  service_activity_status: [
    "Completed",
    "Re-scheduled",
    "ADS",
    "PDS",
    "No Trouble Found",
    "Incomplete",
  ],
  service_type: ["Fiber X", "SME", "BIDA", "SKY", "S2S", "Corporate"],
  service_provider_type: [
    "MSP",
    "MSA SLI",
    "CIELO",
    "BIDA",
    "DISTRIBUTORS",
    "Sub-Con",
    "Linemen",
    "CAR Crew",
  ],
  ftp_test: PASS_FAIL,
  rfc_test: PASS_FAIL,
  ping_test: PASS_FAIL,
  ber_test: PASS_FAIL,
  speed_test: PASS_FAIL,
  other_test: PASS_FAIL,
  joint_testing: PASS_FAIL,
  other_type_test_result: PASS_FAIL,
  errors_found_1: YES_NO,
  errors_found_2: YES_NO,
  bandwidth_requiments_reached_1: YES_NO,
  bandwidth_requiments_reached_2: YES_NO,
};

const LABELS: Partial<Record<SarField, string>> = {
  address_from: "Service or site A address",
  address_to: "Site B address",
  ftp_test: "FTP test",
  rfc_test: "RFC test",
  ber_test: "BER test",
  ping_location_ip: "Ping location or IP address",
  materials_specification_type: "Delivered, replaced or pulled out",
  bandwidth_requiments_reached_1: "Bandwidth requirements reached (1)",
  bandwidth_requiments_reached_2: "Bandwidth requirements reached (2)",
  errors_found_1: "Errors found (1)",
  errors_found_2: "Errors found (2)",
  client_name: "Customer name",
  client_date_signed: "Customer date signed",
};

export function sarLabel(field: SarField): string {
  return (
    LABELS[field] ??
    field.replaceAll("_", " ").replace(/^./, (letter) => letter.toUpperCase())
  );
}

export function requiredSarFields(fields: Partial<SarFields>): SarField[] {
  const required: SarField[] = [
    "description",
    "address_from",
    "service_type",
    "service_activity_status",
    "completion_date",
    "service_provider_type",
    "field_engineers_name",
    "service_provider_name",
    "location_area",
    "assigned_engineer_name",
    "client_name",
    "client_date_signed",
  ];
  if (
    fields.description &&
    ["VAS", "Others", "Modem Pull-out"].includes(fields.description)
  )
    required.push("other_description");
  if (fields.service_provider_type === "Sub-Con")
    required.push("service_provider_other_type");
  if (fields.description === "Repair")
    required.push("diagnostic_report", "details_of_work_done");
  if (fields.description === "New Installation") {
    required.push(
      "ftp_test",
      "rfc_test",
      "ping_test",
      ...SAR_SECTIONS["Client port settings"],
      "errors_found_1",
      "bandwidth_requiments_reached_1",
      "errors_found_2",
      "bandwidth_requiments_reached_2",
      "remarks",
    );
    if (fields.other_type_test_name) required.push("other_type_test_result");
  }
  return required;
}

export const SAR_ACKNOWLEDGMENT =
  "I acknowledge that the service described in this report was attended to and confirm the recorded outcome.";

export interface SarMaterialInput {
  materialId: string;
  quantity: number;
  newSerial?: string;
  modem?: boolean;
  oldMaterialId?: string;
  oldSerial?: string;
  reelNumber?: string;
  startMeter?: number;
  endMeter?: number;
}

export interface SarMaterialOption {
  id: string;
  code: string;
  name: string;
  unit: string;
  kind: "SERIALIZED" | "REEL" | "BULK";
}

export interface SarMaterialSnapshot extends SarMaterialInput {
  material: SarMaterialOption;
  oldMaterial?: SarMaterialOption;
}

export interface SarReport {
  number: string;
  revision: number;
  submittedAt: string;
  fields: SarFields;
  materials: SarMaterialSnapshot[];
}

export interface SarView {
  report: SarReport | null;
  canSubmit: boolean;
  defaults: Partial<SarFields>;
}
