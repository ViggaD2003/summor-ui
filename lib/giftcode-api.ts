export const DEFAULT_API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL?.trim() || "http://localhost:8080";
export const REDEEM_ENDPOINT = "/api/giftcode/redeem";
const REQUEST_TIMEOUT_MS = 60_000;
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;
const ACCEPTED_EXTENSIONS = ["xlsx", "xls"];

export type RedeemGiftcodeInput = {
  file: File;
  code: string;
  signal?: AbortSignal;
};

export type RedeemGiftcodeSuccess = {
  ok: true;
  status: number;
  message: string;
  raw: string;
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

export async function redeemGiftcode(input: RedeemGiftcodeInput): Promise<RedeemGiftcodeSuccess> {
  validateRedeemInput(input.file, input.code);

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort("timeout"), REQUEST_TIMEOUT_MS);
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
    const message = normalizeResponseMessage(raw, response.status);

    if (!response.ok) {
      throw new RedeemGiftcodeError(message, {
        code: "SERVER",
        status: response.status,
        details: raw,
      });
    }

    return {
      ok: true,
      status: response.status,
      message,
      raw,
    };
  } catch (error) {
    if (error instanceof RedeemGiftcodeError) {
      throw error;
    }

    if (isAbortError(error)) {
      throw new RedeemGiftcodeError("Request bị timeout sau 60 giây. Backend có thể đang bận hoặc chưa chạy.", {
        code: "TIMEOUT",
      });
    }

    if (error instanceof TypeError) {
      throw new RedeemGiftcodeError(
        `Không kết nối được tới backend ở ${DEFAULT_API_BASE_URL}. Anh kiểm tra BE hoặc CORS giúp em nhé.`,
        { code: "NETWORK", details: error.message },
      );
    }

    throw new RedeemGiftcodeError("Có lỗi không xác định khi gọi API redeem gift code.", {
      code: "UNKNOWN",
      details: error instanceof Error ? error.message : String(error),
    });
  } finally {
    clearTimeout(timeoutId);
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
  return trimmed;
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
  return error instanceof DOMException && error.name === "AbortError";
}
