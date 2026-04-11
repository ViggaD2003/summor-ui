"use client";

import Image from "next/image";
import { ChangeEvent, DragEvent, useMemo, useRef, useState } from "react";
import {
  buildRequestPreview,
  DEFAULT_API_BASE_URL,
  formatBytes,
  redeemGiftcode,
  RedeemGiftcodeError,
  validateRedeemInput,
} from "@/lib/giftcode-api";

type SubmissionState = "idle" | "uploading" | "success" | "error";

type EventLog = {
  id: number;
  tone: "info" | "success" | "error";
  message: string;
};

export function RedeemDashboard() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dragCounterRef = useRef(0);
  const [giftCode, setGiftCode] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [state, setState] = useState<SubmissionState>("idle");
  const [responseMessage, setResponseMessage] = useState("");
  const [helperMessage, setHelperMessage] = useState("Sẵn sàng gửi request redeem tới backend của anh.");
  const [eventLogs, setEventLogs] = useState<EventLog[]>([
    { id: 1, tone: "info", message: "Sẵn sàng nhận file Excel và gift code." },
  ]);

  const canSubmit = useMemo(
    () => giftCode.trim().length > 0 && !!selectedFile && state !== "uploading",
    [giftCode, selectedFile, state],
  );

  const pushLog = (tone: EventLog["tone"], message: string) => {
    setEventLogs((current) => [{ id: Date.now() + Math.random(), tone, message }, ...current].slice(0, 4));
  };

  const updateFile = (file?: File | null) => {
    if (!file) {
      setIsDragging(false);
      dragCounterRef.current = 0;
      setHelperMessage("Em chưa nhận được file từ thao tác import. Anh thử kéo lại hoặc bấm chọn file thủ công nhé.");
      pushLog("error", "Em không nhận được file nào từ thao tác import. Anh thử kéo lại hoặc bấm chọn file thủ công nhé.");
      return;
    }

    setSelectedFile(file);
    setResponseMessage("");
    setState("idle");
    setIsDragging(false);
    dragCounterRef.current = 0;
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
    setHelperMessage(`Đã nhận file ${file.name}. Sẵn sàng gửi lên ${DEFAULT_API_BASE_URL}.`);
    pushLog("info", `Đã import file: ${file.name} (${formatBytes(file.size)})`);
  };

  const onFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    updateFile(event.target.files?.[0] ?? null);
  };

  const openFilePicker = () => {
    if (state === "uploading") return;
    fileInputRef.current?.click();
  };

  const onDragEnter = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    dragCounterRef.current += 1;
    setIsDragging(true);
  };

  const onDragOver = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    setIsDragging(true);
  };

  const onDragLeave = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
    if (dragCounterRef.current === 0) {
      setIsDragging(false);
    }
  };

  const onDrop = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    dragCounterRef.current = 0;
    setIsDragging(false);
    updateFile(event.dataTransfer.files?.[0] ?? null);
  };

  const resetForm = () => {
    setGiftCode("");
    setSelectedFile(null);
    setState("idle");
    setResponseMessage("");
    setIsDragging(false);
    dragCounterRef.current = 0;
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
    setHelperMessage("Form đã được reset. Anh có thể chọn file và nhập code mới.");
    pushLog("info", "Đã reset form về trạng thái ban đầu.");
  };

  const handleSubmit = async () => {
    try {
      validateRedeemInput(selectedFile, giftCode);
    } catch (error) {
      const message = error instanceof RedeemGiftcodeError ? error.message : "Dữ liệu đầu vào chưa hợp lệ.";
      setState("error");
      setResponseMessage(`${buildRequestPreview(selectedFile, giftCode)}\n< ${message}`);
      setHelperMessage(message);
      pushLog("error", message);
      return;
    }

    if (!selectedFile) return;

    setState("uploading");
    setHelperMessage("Đang upload file và gửi request redeem. Em đã khóa nút để tránh double submit.");
    setResponseMessage(`${buildRequestPreview(selectedFile, giftCode)}\n< Đang chờ backend phản hồi...`);
    pushLog("info", `Đang gửi request tới ${DEFAULT_API_BASE_URL}/api/giftcode/redeem`);

    try {
      const result = await redeemGiftcode({
        file: selectedFile,
        code: giftCode,
      });

      setState("success");
      setHelperMessage("Backend đã nhận request thành công. Flow frontend và BE hiện đã nối đúng nhau rồi nha.");
      setResponseMessage(`${buildRequestPreview(selectedFile, giftCode)}\n< HTTP ${result.status}\n< ${result.message}`);
      pushLog("success", `Backend trả thành công: ${result.message}`);
    } catch (error) {
      const message = error instanceof RedeemGiftcodeError ? error.message : "Có lỗi không xác định khi gửi request.";
      const statusLabel = error instanceof RedeemGiftcodeError && error.status ? `HTTP ${error.status}` : "REQUEST FAILED";
      setState("error");
      setHelperMessage(message);
      setResponseMessage(`${buildRequestPreview(selectedFile, giftCode)}\n< ${statusLabel}\n< ${message}`);
      pushLog("error", message);
    }
  };

  return (
    <main className="relative min-h-screen overflow-hidden bg-[radial-gradient(circle_at_top,_rgba(33,58,123,0.18),_transparent_30%),linear-gradient(180deg,_#09111f_0%,_#101c31_36%,_#172742_100%)] text-white">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,rgba(116,214,255,0.16),transparent_18%),radial-gradient(circle_at_80%_15%,rgba(255,207,112,0.18),transparent_16%),radial-gradient(circle_at_50%_100%,rgba(115,77,255,0.22),transparent_28%)]" />
      <div className="pointer-events-none absolute inset-0 opacity-30 [background-image:linear-gradient(rgba(255,255,255,0.06)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.06)_1px,transparent_1px)] [background-size:44px_44px]" />

      <div className="relative mx-auto flex min-h-screen w-full max-w-7xl items-center px-4 py-8 sm:px-6 lg:px-8 lg:py-12">
        <section className="grid w-full gap-6 lg:grid-cols-[1fr_0.92fr]">
          <article className="relative overflow-hidden rounded-[32px] border border-sky-200/20 bg-white/10 p-6 shadow-[0_25px_80px_rgba(2,8,23,0.45)] backdrop-blur-xl sm:p-8">
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(103,232,249,0.14),transparent_26%),linear-gradient(180deg,rgba(255,255,255,0.14),rgba(255,255,255,0.06))]" />
            <div className="absolute right-0 top-0 h-40 w-40 rounded-full bg-amber-300/20 blur-3xl" />
            <div className="absolute bottom-0 left-0 h-48 w-48 rounded-full bg-sky-400/20 blur-3xl" />

            <div className="relative">
              <div className="mb-6 overflow-hidden rounded-[28px] border border-amber-200/20 bg-black/15 p-4 sm:p-5">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="relative mx-auto flex w-full max-w-[420px] items-center justify-center sm:mx-0">
                    <Image
                      src="/summoners-war-logo.svg"
                      alt="Summoners War"
                      width={420}
                      height={147}
                      priority
                      className="h-auto w-full drop-shadow-[0_16px_30px_rgba(0,0,0,0.45)]"
                    />
                  </div>
                  <div className="rounded-full border border-amber-300/30 bg-amber-300/15 px-4 py-2 text-center text-xs font-black uppercase tracking-[0.24em] text-amber-100">
                    Summoners War
                  </div>
                </div>
                <p className="mt-4 text-center text-sm leading-7 text-slate-300 sm:text-left">
                  Em đã chừa sẵn banner logo cho FE. Nếu anh muốn dùng đúng ảnh anh gửi, chỉ cần thay file <span className="font-black text-white">public/summoners-war-logo.svg</span> bằng ảnh PNG/WebP thật là xong.
                </p>
              </div>

              <div className="mb-6 flex items-start justify-between gap-4">
                <div>
                  <p className="text-sm font-black uppercase tracking-[0.3em] text-sky-100/75">Redeem form</p>
                  <h1 className="mt-3 text-4xl font-black tracking-tight text-white sm:text-5xl">
                    Nhập dữ liệu và bấm chạy
                  </h1>
                </div>
                <div className="rounded-full border border-amber-300/30 bg-amber-300/15 px-4 py-2 text-xs font-black uppercase tracking-[0.24em] text-amber-100">
                  LEGO Style
                </div>
              </div>

              <p className="max-w-2xl text-base leading-8 text-slate-200 sm:text-lg">
                Frontend giờ đã có validate input, gọi API qua service riêng, timeout request và phân loại lỗi để người dùng biết chính xác đang vướng ở đâu.
              </p>

              <div className="mt-4 rounded-[22px] border border-sky-200/15 bg-slate-950/25 px-4 py-4 text-sm leading-7 text-sky-50">
                <span className="font-black uppercase tracking-[0.12em] text-sky-100">Integration status</span>
                <p className="mt-1 text-slate-200">{helperMessage}</p>
              </div>

              <div className="mt-8 grid gap-5">
                <label className="block space-y-3">
                  <span className="text-base font-bold text-sky-50">Gift code</span>
                  <input
                    value={giftCode}
                    onChange={(event) => setGiftCode(event.target.value.toUpperCase())}
                    placeholder="Ví dụ: SW2026HAPPY"
                    className="w-full rounded-[24px] border border-white/15 bg-slate-950/35 px-5 py-4 text-lg font-semibold text-white outline-none transition placeholder:text-slate-400 focus:border-sky-300/70 focus:bg-slate-950/45 focus:ring-4 focus:ring-sky-300/15"
                  />
                </label>

                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-base font-bold text-sky-50">File Excel tài khoản</span>
                    <button
                      type="button"
                      onClick={openFilePicker}
                      className="text-sm font-black uppercase tracking-[0.12em] text-amber-200 transition hover:text-amber-100"
                    >
                      Chọn file thủ công
                    </button>
                  </div>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".xlsx,.xls"
                    className="hidden"
                    onChange={onFileChange}
                  />

                  <label
                    onDragEnter={onDragEnter}
                    onDragOver={onDragOver}
                    onDragLeave={onDragLeave}
                    onDrop={onDrop}
                    onClick={(event) => {
                      if (isDragging) {
                        event.preventDefault();
                        return;
                      }
                      openFilePicker();
                    }}
                    className={`group flex min-h-64 w-full cursor-pointer flex-col items-center justify-center rounded-[30px] border-2 border-dashed px-6 py-8 text-center transition ${
                      isDragging
                        ? "border-amber-300/80 bg-amber-200/10"
                        : "border-sky-100/20 bg-slate-950/20 hover:border-amber-200/60 hover:bg-slate-950/30"
                    }`}
                  >
                    <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full border border-amber-200/30 bg-amber-200/10 text-3xl">
                      ✦
                    </div>
                    <span className="text-3xl font-black tracking-tight text-white sm:text-4xl">
                      Kéo thả file Excel vào đây
                    </span>
                    <span className="mt-3 max-w-xl text-base leading-7 text-slate-300">
                      Hỗ trợ file .xlsx / .xls, tối đa 5MB. Backend đọc sheet đầu tiên và lấy Hive ID ở cột đầu tiên để redeem tự động.
                    </span>
                    <span className="mt-6 rounded-full border border-white/10 bg-white/90 px-5 py-3 text-base font-black text-slate-800 shadow-[0_10px_30px_rgba(255,255,255,0.08)]">
                      {selectedFile ? `${selectedFile.name} • ${formatBytes(selectedFile.size)}` : "Chưa có file nào được chọn"}
                    </span>
                    <span className="mt-3 text-sm font-semibold text-sky-100/85">
                      {selectedFile
                        ? "File đã được import vào form. Anh có thể bấm Redeem ngay hoặc chọn lại file khác."
                        : "Anh có thể kéo file vào đây hoặc bấm bất kỳ đâu trong khung để chọn file."}
                    </span>
                  </label>
                </div>

                <div className="flex flex-col gap-4 pt-2 sm:flex-row">
                  <button
                    type="button"
                    onClick={handleSubmit}
                    disabled={!canSubmit}
                    className="inline-flex flex-1 items-center justify-center rounded-[24px] bg-[linear-gradient(135deg,#fbbf24_0%,#f59e0b_55%,#d97706_100%)] px-6 py-4 text-lg font-black text-slate-950 shadow-[0_18px_30px_rgba(245,158,11,0.28)] transition hover:scale-[1.01] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {state === "uploading" ? "Đang gửi request..." : "Redeem ngay"}
                  </button>
                  <button
                    type="button"
                    onClick={resetForm}
                    className="inline-flex flex-1 items-center justify-center rounded-[24px] border border-white/15 bg-white/10 px-6 py-4 text-lg font-black text-white transition hover:bg-white/15"
                  >
                    Reset form
                  </button>
                </div>
              </div>
            </div>
          </article>

          <article className="relative overflow-hidden rounded-[32px] border border-amber-200/20 bg-white/10 p-6 shadow-[0_25px_80px_rgba(2,8,23,0.45)] backdrop-blur-xl sm:p-8">
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(250,204,21,0.12),transparent_18%),radial-gradient(circle_at_bottom_right,rgba(56,189,248,0.16),transparent_26%),linear-gradient(180deg,rgba(255,255,255,0.14),rgba(255,255,255,0.06))]" />
            <div className="absolute -right-8 top-10 h-40 w-40 rounded-full bg-sky-300/15 blur-3xl" />

            <div className="relative">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-sm font-black uppercase tracking-[0.3em] text-sky-100/75">Response panel</p>
                  <h2 className="mt-3 text-4xl font-black tracking-tight text-white sm:text-5xl">
                    Kết quả trả về từ backend
                  </h2>
                </div>
                <div className={`rounded-full border px-4 py-2 text-sm font-black ${badgeClassName(state)}`}>
                  {labelForState(state)}
                </div>
              </div>

              <div className="mt-8 rounded-[28px] border border-emerald-300/15 bg-[#020617]/90 p-6 shadow-[inset_0_0_0_1px_rgba(148,163,184,0.12)]">
                <p className="text-xs font-black uppercase tracking-[0.28em] text-slate-500">Console output</p>
                <div className="mt-4 min-h-56 whitespace-pre-wrap break-words font-mono text-base leading-8 text-emerald-300 sm:text-lg">
                  {responseMessage || `${buildRequestPreview(selectedFile, giftCode)}\n< Chờ backend phản hồi hoặc bắt đầu redeem...`}
                </div>
              </div>

              <div className="mt-6 rounded-[24px] border border-amber-300/30 bg-amber-300/10 p-5 text-base leading-8 text-amber-50">
                <p className="font-black uppercase tracking-[0.14em] text-amber-100">Lưu ý tích hợp backend</p>
                <p className="mt-2">
                  Endpoint hiện tại đã khớp với frontend: <span className="font-black">{DEFAULT_API_BASE_URL}/api/giftcode/redeem</span>, method <span className="font-black">POST</span>, body <span className="font-black">multipart/form-data</span> gồm <span className="font-black">file</span> và <span className="font-black">code</span>.
                </p>
              </div>

              <div className="mt-6 grid gap-3 rounded-[24px] border border-white/10 bg-slate-950/25 p-5">
                {eventLogs.map((event) => (
                  <div key={event.id} className="flex items-start gap-3 rounded-2xl border border-white/10 bg-white/5 px-4 py-4">
                    <span className={`mt-1 h-3 w-3 rounded-full ${eventToneClassName(event.tone)}`} />
                    <p className="text-sm leading-7 text-slate-200">{event.message}</p>
                  </div>
                ))}
              </div>
            </div>
          </article>
        </section>
      </div>
    </main>
  );
}

function badgeClassName(state: SubmissionState) {
  switch (state) {
    case "success":
      return "border-emerald-300/30 bg-emerald-300/15 text-emerald-100";
    case "error":
      return "border-rose-300/30 bg-rose-300/15 text-rose-100";
    case "uploading":
      return "border-amber-300/30 bg-amber-300/15 text-amber-100";
    default:
      return "border-sky-200/20 bg-sky-200/10 text-sky-100";
  }
}

function labelForState(state: SubmissionState) {
  switch (state) {
    case "success":
      return "Thành công";
    case "error":
      return "Có lỗi";
    case "uploading":
      return "Đang xử lý";
    default:
      return "Sẵn sàng";
  }
}

function eventToneClassName(tone: EventLog["tone"]) {
  switch (tone) {
    case "success":
      return "bg-emerald-400";
    case "error":
      return "bg-rose-400";
    default:
      return "bg-sky-400";
  }
}
