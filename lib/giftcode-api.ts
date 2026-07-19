export const DEFAULT_API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL?.trim() || "http://localhost:8080" || "https://summor.onrender.com";
export const REDEEM_ENDPOINT = "/api/giftcode/redeem";
const START_JOB_TIMEOUT_MS = 30_000;
const POLL_INTERVAL_MS = 2_000;
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;
const ACCEPTED_EXTENSIONS = ["xlsx", "xls"];

export type RedeemGiftcodeInput = {
  file: File;
  code: string;
  signal?: AbortSignal;
};

export type RedeemJobAccountStatus = "PENDING" | "RUNNING" | "SUCCESS" | "FAILED";
export type RedeemJobStatus = "QUEUED" | "RUNNING" | "COMPLETED" | "FAILED";

export type RedeemJobAccountResult = {
  hiveId: string;
  hiveServer: string;
  status: RedeemJobAccountStatus;
  code?: string | null;
  error?: string | null;
};

export type RedeemJobResponse = {
  jobId: string;
  status: RedeemJobStatus;
  total: number;
  message: string;
};

export type RedeemJobDetail = {
  jobId: string;
  status: RedeemJobStatus;
  giftCode: string;
  total: number;
  done: number;
  createdAt: string;
  updatedAt: string;
  error?: string | null;
  results: RedeemJobAccountResult[];
};

export type RedeemGiftcodeErrorCode =
  | "VALIDATION"
  | "NETWORK"
  | "TIMEOUT"
  | "SERVER"
  | "UNKNOWN";

export class RedeemGiftcodeError extends Error {
  code: RedeemGiftcodeErrorCode;
  status?: number;
  details?: string;

  constructor(message: string, options: { code: RedeemGiftcodeErrorCode; status?: number; details?: string }) {
    super(message);
    this.name = "RedeemGiftcodeError";
    this.code = options.code;
    this.status = options.status;
    this.details = options.details;
  }
}

export function validateRedeemInput(file: File | null, code: string) {
  if (!file) {
    throw new RedeemGiftcodeError("Anh cần chọn file Excel trước nha.", { code: "VALIDATION" });
  }

  if (!code.trim()) {
    throw new RedeemGiftcodeError("Anh nhập gift code giúp em trước nhé.", { code: "VALIDATION" });
  }

  const extension = file.name.split(".").pop()?.toLowerCase();
  if (!extension || !ACCEPTED_EXTENSIONS.includes(extension)) {
    throw new RedeemGiftcodeError("File không đúng định dạng. Em chỉ nhận .xlsx hoặc .xls thôi nha.", {
      code: "VALIDATION",
    });
  }

  if (file.size === 0) {
    throw new RedeemGiftcodeError("File đang rỗng, anh kiểm tra lại giúp em nha.", { code: "VALIDATION" });
  }

  if (file.size > MAX_FILE_SIZE_BYTES) {
    throw new RedeemGiftcodeError("File vượt quá 5MB. Anh thử giảm dữ liệu hoặc tách file nhỏ hơn nhé.", {
      code: "VALIDATION",
    });
  }
}

export async function startRedeemJob(input: RedeemGiftcodeInput): Promise<RedeemJobResponse> {
  validateRedeemInput(input.file, input.code);

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort("timeout"), START_JOB_TIMEOUT_MS);
  const signal = mergeAbortSignals(controller.signal, input.signal);

  try {
    const formData = new FormData();
    formData.append("file", input.file);
    formData.append("code", input.code.trim());

    const response = await fetch(`${DEFAULT_API_BASE_URL}${REDEEM_ENDPOINT}`, {
      method: "POST",
      body: formData,
      signal,
    });

    const raw = await response.text();
    const data = tryParseJson<RedeemJobResponse>(raw);
    const message = data?.message || normalizeResponseMessage(raw, response.status);

    if (!response.ok) {
      throw new RedeemGiftcodeError(message, {
        code: "SERVER",
        status: response.status,
        details: raw,
      });
    }

    if (!data?.jobId) {
      throw new RedeemGiftcodeError("Backend không trả về jobId hợp lệ.", {
        code: "SERVER",
        status: response.status,
        details: raw,
      });
    }

    return data;
  } catch (error) {
    throw normalizeApiError(error, START_JOB_TIMEOUT_MS);
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function getRedeemJob(jobId: string, signal?: AbortSignal): Promise<RedeemJobDetail> {
  try {
    const response = await fetch(`${DEFAULT_API_BASE_URL}${REDEEM_ENDPOINT}/${jobId}`, {
      method: "GET",
      signal,
      cache: "no-store",
    });

    const raw = await response.text();
    const data = tryParseJson<RedeemJobDetail>(raw);
    const message = normalizeResponseMessage(raw, response.status);

    if (!response.ok) {
      throw new RedeemGiftcodeError(message, {
        code: "SERVER",
        status: response.status,
        details: raw,
      });
    }

    if (!data?.jobId) {
      throw new RedeemGiftcodeError("Backend trả về job status không hợp lệ.", {
        code: "SERVER",
        status: response.status,
        details: raw,
      });
    }

    return data;
  } catch (error) {
    throw normalizeApiError(error);
  }
}

export async function waitForRedeemJob(
  jobId: string,
  options: {
    signal?: AbortSignal;
    onProgress?: (job: RedeemJobDetail) => void;
    intervalMs?: number;
  } = {},
) {
  const intervalMs = options.intervalMs ?? POLL_INTERVAL_MS;

  while (true) {
    if (options.signal?.aborted) {
      throw new RedeemGiftcodeError("Đã hủy theo dõi tiến trình job redeem.", { code: "TIMEOUT" });
    }

    const job = await getRedeemJob(jobId, options.signal);
    options.onProgress?.(job);

    if (job.status === "COMPLETED" || job.status === "FAILED") {
      return job;
    }

    await delay(intervalMs, options.signal);
  }
}

export function buildRequestPreview(file: File | null, code: string) {
  return [
    `$ POST ${REDEEM_ENDPOINT}`,
    `> API base: ${DEFAULT_API_BASE_URL}`,
    `> upload file: ${file ? `${file.name} (${formatBytes(file.size)})` : "<chưa chọn file>"}`,
    `> code: ${code.trim() || "<trống>"}`,
  ].join("\n");
}

export function buildJobConsole(job: RedeemJobDetail) {
  const lines = [
    `$ GET ${REDEEM_ENDPOINT}/${job.jobId}`,
    `< status: ${job.status}`,
    `< progress: ${job.done}/${job.total}`,
    `< updatedAt: ${job.updatedAt}`,
  ];

  for (const result of job.results) {
    const suffix = result.status === "SUCCESS"
      ? `code=${result.code ?? job.giftCode}`
      : result.error
        ? `error=${result.error}`
        : "";
    lines.push(`- ${result.hiveId} [${result.hiveServer}] -> ${result.status}${suffix ? ` | ${suffix}` : ""}`);
  }

  if (job.error) {
    lines.push(`! jobError: ${job.error}`);
  }

  return lines.join("\n");
}

export function summarizeJob(job: RedeemJobDetail) {
  const successCount = job.results.filter((item) => item.status === "SUCCESS").length;
  const failedCount = job.results.filter((item) => item.status === "FAILED").length;
  const runningCount = job.results.filter((item) => item.status === "RUNNING").length;
  const pendingCount = job.results.filter((item) => item.status === "PENDING").length;

  return { successCount, failedCount, runningCount, pendingCount };
}

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function normalizeResponseMessage(raw: string, status: number) {
  const trimmed = raw.trim();
  if (!trimmed) {
    return status >= 200 && status < 300
      ? "Backend đã nhận request thành công."
      : `Backend trả lỗi HTTP ${status}.`;
  }

  try {
    const parsed = JSON.parse(trimmed) as { message?: string; error?: string };
    return parsed.message || parsed.error || trimmed;
  } catch {
    return trimmed;
  }
}

function mergeAbortSignals(...signals: Array<AbortSignal | undefined>) {
  const controller = new AbortController();

  const onAbort = () => controller.abort();

  for (const signal of signals) {
    if (!signal) continue;
    if (signal.aborted) {
      controller.abort();
      break;
    }
    signal.addEventListener("abort", onAbort, { once: true });
  }

  return controller.signal;
}

function isAbortError(error: unknown) {
  return (error instanceof DOMException && error.name === "AbortError") || error === "timeout";
}

function normalizeApiError(error: unknown, timeoutMs?: number) {
  if (error instanceof RedeemGiftcodeError) {
    return error;
  }

  if (isAbortError(error)) {
    return new RedeemGiftcodeError(
      timeoutMs
        ? `Request khởi tạo job bị timeout sau ${Math.floor(timeoutMs / 1000)} giây.`
        : "Request đã bị hủy.",
      { code: timeoutMs ? "TIMEOUT" : "NETWORK" },
    );
  }

  if (error instanceof TypeError) {
    return new RedeemGiftcodeError(
      `Không kết nối được tới backend ở ${DEFAULT_API_BASE_URL}. Anh kiểm tra BE hoặc CORS giúp em nhé.`,
      { code: "NETWORK", details: error.message },
    );
  }

  return new RedeemGiftcodeError("Có lỗi không xác định khi gọi API redeem gift code.", {
    code: "UNKNOWN",
    details: error instanceof Error ? error.message : String(error),
  });
}

function tryParseJson<T>(raw: string): T | null {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function delay(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new RedeemGiftcodeError("Đã hủy theo dõi tiến trình job redeem.", { code: "TIMEOUT" }));
      return;
    }

    const timeoutId = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);

    const onAbort = () => {
      clearTimeout(timeoutId);
      reject(new RedeemGiftcodeError("Đã hủy theo dõi tiến trình job redeem.", { code: "TIMEOUT" }));
    };

    signal?.addEventListener("abort", onAbort, { once: true });
  });
}
