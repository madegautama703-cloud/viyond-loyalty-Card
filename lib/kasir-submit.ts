export type KasirSubmitStatus = 'confirmed' | 'pending' | 'failed';

export interface KasirWebhookClassification {
  status: KasirSubmitStatus;
  confirmed: boolean;
  message: string;
  confirmedStamps?: number;
  parsedBody?: unknown;
}

const ACCEPTED_ONLY_PATTERNS = [
  'workflow was started',
  'workflow got started',
  'request received',
  'accepted',
  'queued',
  'pending',
  'processing',
  'menunggu konfirmasi',
  'permintaan diterima',
];

const CONFIRMED_STATUS_VALUES = new Set([
  'confirmed',
  'saved',
  'completed',
  'success',
  'ok',
  'done',
]);

const PENDING_STATUS_VALUES = new Set([
  'pending',
  'accepted',
  'queued',
  'received',
  'started',
  'processing',
]);

const FAILED_STATUS_VALUES = new Set([
  'failed',
  'error',
  'rejected',
  'invalid',
]);

function extractObjectRecord(parsed: unknown): Record<string, unknown> | null {
  if (!parsed) return null;
  if (Array.isArray(parsed)) {
    const first = parsed[0];
    if (first && typeof first === 'object' && !Array.isArray(first)) {
      return first as Record<string, unknown>;
    }
    return null;
  }
  if (typeof parsed === 'object') {
    return parsed as Record<string, unknown>;
  }
  return null;
}

function extractConfirmedStamps(record: Record<string, unknown>): number | undefined {
  const candidates = [
    record.Total_Stempel,
    record.total_stempel,
    record.stampsAfter,
    record.confirmedStamps,
  ];
  for (const val of candidates) {
    if (val !== undefined && val !== null && val !== '') {
      const num = Number(val);
      if (Number.isFinite(num)) {
        return num;
      }
    }
  }
  return undefined;
}

export function classifyN8nWebhookResponse(
  httpStatus: number,
  rawBody: string
): KasirWebhookClassification {
  const trimmed = rawBody.trim();
  let parsedBody: unknown = undefined;

  if (trimmed.length > 0) {
    try {
      parsedBody = JSON.parse(trimmed);
    } catch {
      parsedBody = undefined;
    }
  }

  // Non-2xx HTTP status -> failed
  if (httpStatus < 200 || httpStatus >= 300) {
    const record = extractObjectRecord(parsedBody);
    const errDetail =
      (typeof record?.error === 'string' && record.error) ||
      (typeof record?.message === 'string' && record.message) ||
      `Server webhook mengembalikan status ${httpStatus}`;

    return {
      status: 'failed',
      confirmed: false,
      message: errDetail,
      parsedBody,
    };
  }

  // HTTP 202 Accepted -> request diterima tetapi belum terkonfirmasi selesai
  if (httpStatus === 202) {
    return {
      status: 'pending',
      confirmed: false,
      message: 'Menunggu konfirmasi',
      parsedBody,
    };
  }

  // Empty 2xx body -> diterima tanpa bukti konfirmasi penyimpanan
  if (trimmed.length === 0) {
    return {
      status: 'pending',
      confirmed: false,
      message: 'Menunggu konfirmasi',
      parsedBody,
    };
  }

  const record = extractObjectRecord(parsedBody);

  if (record) {
    const statusStr =
      typeof record.status === 'string' ? record.status.trim().toLowerCase() : '';
    const messageStr =
      typeof record.message === 'string'
        ? record.message.trim().toLowerCase()
        : '';

    // Explicit failure inside JSON body
    if (
      record.success === false ||
      record.ok === false ||
      FAILED_STATUS_VALUES.has(statusStr) ||
      (typeof record.error === 'string' && record.error.trim().length > 0) ||
      record.code === 0
    ) {
      const errDetail =
        (typeof record.error === 'string' && record.error) ||
        (typeof record.message === 'string' && record.message) ||
        'Webhook melaporkan kegagalan saat memproses pesanan.';
      return {
        status: 'failed',
        confirmed: false,
        message: errDetail,
        parsedBody,
      };
    }

    // Explicit pending / accepted-only indicators (including n8n default "Workflow was started")
    if (
      record.confirmed === false ||
      PENDING_STATUS_VALUES.has(statusStr) ||
      ACCEPTED_ONLY_PATTERNS.some((p) => messageStr.includes(p))
    ) {
      return {
        status: 'pending',
        confirmed: false,
        message: 'Menunggu konfirmasi',
        parsedBody,
      };
    }

    // Explicit confirmation flags or persisted Google Sheets / order fields
    const hasSavedSheetFields =
      record.Customer_ID !== undefined ||
      record.customer_id !== undefined ||
      record.Total_Stempel !== undefined ||
      record.total_stempel !== undefined ||
      record.stampsAfter !== undefined ||
      record.row_number !== undefined ||
      record.rowNumber !== undefined ||
      record.updatedRange !== undefined ||
      record.spreadsheetId !== undefined;

    const hasExplicitConfirmation =
      record.confirmed === true ||
      record.saved === true ||
      record.success === true ||
      record.ok === true ||
      CONFIRMED_STATUS_VALUES.has(statusStr) ||
      hasSavedSheetFields;

    if (hasExplicitConfirmation) {
      return {
        status: 'confirmed',
        confirmed: true,
        message:
          typeof record.message === 'string' && record.message.trim().length > 0
            ? record.message.trim()
            : 'Pesanan terkonfirmasi',
        confirmedStamps: extractConfirmedStamps(record),
        parsedBody,
      };
    }

    // Any other unrecognized 2xx JSON object without confirmation -> pending
    return {
      status: 'pending',
      confirmed: false,
      message: 'Menunggu konfirmasi',
      parsedBody,
    };
  }

  // Plain-text 2xx body
  const lowerText = trimmed.toLowerCase();
  if (ACCEPTED_ONLY_PATTERNS.some((p) => lowerText.includes(p))) {
    return {
      status: 'pending',
      confirmed: false,
      message: 'Menunggu konfirmasi',
      parsedBody,
    };
  }

  if (lowerText === 'ok' || lowerText === 'confirmed' || lowerText === 'saved') {
    return {
      status: 'confirmed',
      confirmed: true,
      message: 'Pesanan terkonfirmasi',
      parsedBody,
    };
  }

  // Unverified plain text 2xx -> treat as pending, do not assume confirmed
  return {
    status: 'pending',
    confirmed: false,
    message: 'Menunggu konfirmasi',
    parsedBody,
  };
}
