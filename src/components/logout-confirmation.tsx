"use client";

import { useEffect, useId, useRef } from "react";
import { X } from "lucide-react";

// Hỏi lại trước khi hủy phiên; hộp thoại chỉ nhận lựa chọn, việc gọi API do HrmAppShell thực hiện.
export default function LogoutConfirmation({
  busy,
  onCancel,
  onConfirm,
}: {
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const id = useId();

  // Mở hộp thoại ở giữa màn hình và ưu tiên nút Hủy để Enter không vô tình kết thúc phiên.
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    cancelRef.current?.focus();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-description`}
      aria-busy={busy}
      onCancel={(event) => {
        // Escape chỉ đóng hộp trước khi xác nhận; khi đã gửi API phải chờ luồng hủy phiên hoàn tất.
        event.preventDefault();
        if (!busy) onCancel();
      }}
      onClick={(event) => {
        if (!busy && event.target === event.currentTarget) onCancel();
      }}
      className="fixed inset-0 m-auto w-[calc(100%_-_2rem)] max-w-md rounded-lg border border-border bg-white p-0 text-foreground shadow-xl backdrop:bg-black/30"
    >
      <div className="p-6">
        <div className="flex items-center justify-between gap-4">
          <h2 id={`${id}-title`} className="font-display text-lg font-semibold">
            Xác nhận đăng xuất
          </h2>
          <button
            type="button"
            aria-label="Đóng"
            disabled={busy}
            onClick={onCancel}
            className="grid size-8 place-items-center rounded-md hover:bg-muted disabled:opacity-50"
          >
            <X className="size-4" />
          </button>
        </div>
        <p id={`${id}-description`} className="mt-3 text-sm text-muted-foreground">
          Bạn có chắc chắn muốn đăng xuất khỏi phiên làm việc này?
        </p>
        <div className="mt-6 flex justify-end gap-3">
          <button
            ref={cancelRef}
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="h-10 rounded-md border border-border px-4 text-sm font-medium hover:bg-muted disabled:opacity-50"
          >
            Hủy
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className="h-10 rounded-md bg-destructive px-4 text-sm font-semibold text-white hover:bg-destructive/90 disabled:opacity-50"
          >
            {busy ? "Đang đăng xuất…" : "Đăng xuất"}
          </button>
        </div>
      </div>
    </dialog>
  );
}
