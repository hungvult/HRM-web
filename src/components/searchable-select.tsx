"use client";

import { Check, ChevronDown, LoaderCircle, Search } from "lucide-react";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  fetchEmployees,
  getErrorMessage,
  type EmployeeRecord,
  type EmployeeReference,
  type EmploymentStatus,
} from "@/lib/hrm-api";
import { matchesSearch } from "@/lib/hrm-format";

export type SelectOption = { value: string; label: string; detail?: string };
type OptionPage = { options: SelectOption[]; hasNext: boolean };
type Loader = (
  query: string,
  page: number,
  signal: AbortSignal,
) => Promise<OptionPage>;
type Props = {
  id?: string;
  name?: string;
  label: string;
  placeholder?: string;
  value?: string;
  defaultValue?: string | number;
  onChange?: (value: string, option?: SelectOption) => void;
  options?: SelectOption[];
  selectedOption?: SelectOption;
  loadOptions?: Loader;
  required?: boolean;
  disabled?: boolean;
  className?: string;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
};
const noOptions: SelectOption[] = [];

// Gộp các trang theo ID; bản ghi trùng được cập nhật nhãn, không xuất hiện hai lần.
function mergeOptions(previous: SelectOption[], next: SelectOption[]) {
  return Array.from(
    new Map([...previous, ...next].map((item) => [item.value, item])).values(),
  );
}

// Dùng cho ô chọn dữ liệu nghiệp vụ: tìm kiếm chỉ đọc; form vẫn gửi ID qua trường name cũ.
// options phục vụ danh mục đã tải, loadOptions phục vụ tìm nhân viên theo từng trang API.
export function SearchableSelect({
  id,
  name,
  label,
  placeholder = "Chọn một mục",
  value: controlledValue,
  defaultValue = "",
  onChange,
  options = noOptions,
  selectedOption,
  loadOptions,
  required = false,
  disabled = false,
  className = "",
  ...aria
}: Props) {
  const generatedId = useId();
  const controlId = id ?? generatedId;
  const panelRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [localValue, setLocalValue] = useState(String(defaultValue));
  const value = controlledValue ?? localValue;
  const [choice, setChoice] = useState<SelectOption>();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [retry, setRetry] = useState(0);
  const [active, setActive] = useState(0);
  const [invalid, setInvalid] = useState(false);
  const [remote, setRemote] = useState({
    query: "",
    page: -1,
    options: noOptions,
    hasNext: false,
    error: "",
    loading: false,
  });
  const [position, setPosition] = useState({
    left: 0,
    top: 0,
    width: 240,
    maxHeight: 320,
  });
  const selected =
    options.find((item) => item.value === value) ??
    (choice?.value === value ? choice : undefined) ??
    (selectedOption?.value === value ? selectedOption : undefined);
  const matching = loadOptions
    ? remote.options
    : options.filter((item) =>
        matchesSearch(query, [item.label, item.detail ?? ""]),
      );
  // Khi từ khóa đổi, không cho chọn kết quả của từ khóa trước trong lúc chờ API mới.
  const visible =
    loadOptions && remote.query !== query
      ? noOptions
      : matching.slice(0, loadOptions ? matching.length : (page + 1) * 20);
  const loading =
    !!loadOptions &&
    (remote.loading || remote.query !== query || remote.page !== page);
  const error = remote.query === query ? remote.error : "";
  const hasNext = loadOptions
    ? remote.hasNext
    : matching.length > visible.length;
  const invalidMessage =
    required && invalid && !value
      ? `Vui lòng chọn ${label.toLocaleLowerCase("vi")}.`
      : "";

  // Popover ở lớp trên cùng giúp danh sách không bị cắt bởi thẻ bảng hoặc dialog đang mở.
  // Vị trí bám theo ô chọn; cuộn trang hoặc đổi kích thước đều tính lại khoảng trống.
  useLayoutEffect(() => {
    if (!open || disabled) return;
    const panel = panelRef.current;
    if (!panel) return;
    const place = () => {
      const rect = buttonRef.current?.getBoundingClientRect();
      if (!rect) return;
      const below = window.innerHeight - rect.bottom - 12;
      const above = rect.top - 12;
      const upward = below < 240 && above > below;
      const height = Math.max(80, Math.min(320, upward ? above : below));
      const width = Math.min(Math.max(rect.width, 260), window.innerWidth - 16);
      setPosition({
        left: Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)),
        top: upward ? Math.max(8, rect.top - height - 4) : rect.bottom + 4,
        width,
        maxHeight: height,
      });
    };
    place();
    panel.showPopover();
    searchRef.current?.focus();
    const toggle = (event: Event) => {
      if ((event as ToggleEvent).newState === "closed") setOpen(false);
    };
    panel.addEventListener("toggle", toggle);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      panel.removeEventListener("toggle", toggle);
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      if (panel.matches(":popover-open")) panel.hidePopover();
    };
  }, [open, disabled]);

  // Chỉ tìm khi mở ô chọn; hủy bộ đếm và request cũ khi đổi từ khóa, đóng form hoặc đổi quyền.
  // Lỗi giữ lại các trang đã tải và cung cấp Thử lại cho đúng trang lỗi, không tự gọi liên tục.
  useEffect(() => {
    if (!open || disabled || !loadOptions) return;
    const controller = new AbortController();
    const timer = setTimeout(
      () => {
        setRemote((previous) => ({
          ...previous,
          query,
          error: "",
          loading: true,
          options:
            page > 0 && previous.query === query ? previous.options : noOptions,
        }));
        loadOptions(query.trim(), page, controller.signal)
          .then((result) => {
            if (controller.signal.aborted) return;
            setRemote((previous) => ({
              query,
              page,
              options: mergeOptions(
                page > 0 && previous.query === query
                  ? previous.options
                  : noOptions,
                result.options,
              ),
              hasNext: result.hasNext,
              error: "",
              loading: false,
            }));
          })
          .catch((failure: unknown) => {
            if (controller.signal.aborted) return;
            setRemote((previous) => ({
              ...previous,
              query,
              page,
              error: getErrorMessage(failure),
              loading: false,
            }));
          });
      },
      query ? 300 : 0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, disabled, loadOptions, query, page, retry]);

  // Mở lại luôn bắt đầu từ trang đầu nhưng giữ nhãn mục đã chọn ở nút bên ngoài.
  function show() {
    if (disabled || buttonRef.current?.matches(":disabled")) return;
    if (loadOptions)
      setRemote({
        query: "",
        page: -1,
        options: noOptions,
        hasNext: false,
        error: "",
        loading: false,
      });
    setQuery("");
    setPage(0);
    setActive(0);
    setOpen(true);
  }
  // Chỉ lựa chọn từ kết quả hợp lệ; từ khóa người dùng gõ không trở thành ID gửi đi.
  function choose(option?: SelectOption) {
    const next = option?.value ?? "";
    setChoice(option);
    setLocalValue(next);
    setInvalid(false);
    onChange?.(next, option);
    setOpen(false);
    buttonRef.current?.focus();
  }
  // Không tải thêm khi request đang chạy hoặc lỗi; người dùng phải thử lại trang lỗi trước.
  function more() {
    if (hasNext && !loading && !error) setPage((current) => current + 1);
  }
  const selectable =
    required || query
      ? visible
      : [{ value: "", label: placeholder }, ...visible];

  return (
    <div className="min-w-0">
      {name && (
        <input
          type="hidden"
          name={name}
          value={value}
          disabled={disabled}
          data-focus-id={controlId}
        />
      )}
      {required && (
        <input
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          value={value}
          onChange={() => {}}
          required
          disabled={disabled}
          onInvalid={(event) => {
            event.preventDefault();
            setInvalid(true);
            buttonRef.current?.focus();
          }}
        />
      )}
      <button
        ref={buttonRef}
        id={controlId}
        type="button"
        role="combobox"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open && !disabled}
        aria-controls={controlId + "-list"}
        aria-invalid={aria["aria-invalid"] || !!invalidMessage}
        aria-describedby={
          invalidMessage ? controlId + "-required" : aria["aria-describedby"]
        }
        disabled={disabled}
        onBlur={(event) => {
          // Shift+Tab có thể đi từ ô tìm về nút chọn rồi ra ngoài; lúc đó cũng phải đóng.
          if (!panelRef.current?.contains(event.relatedTarget)) setOpen(false);
        }}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            show();
          }
        }}
        className={
          "flex h-10 w-full min-w-0 items-center gap-2 rounded-md border border-input bg-background px-3 text-left text-sm font-normal outline-none focus:border-ring focus:ring-1 focus:ring-ring disabled:bg-muted disabled:text-muted-foreground aria-invalid:border-destructive " +
          className
        }
      >
        <span
          className={
            "min-w-0 flex-1 truncate " + (!value ? "text-muted-foreground" : "")
          }
        >
          {selected?.label ?? (value ? `ID ${value}` : placeholder)}
        </span>
        <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
      </button>
      {invalidMessage && (
        <p
          id={controlId + "-required"}
          role="alert"
          className="mt-1 text-xs text-destructive"
        >
          {invalidMessage}
        </p>
      )}
      <div
        ref={panelRef}
        popover="auto"
        style={{ ...position, right: "auto", bottom: "auto" }}
        className="fixed m-0 hidden flex-col overflow-hidden rounded-md border border-border bg-white p-0 text-foreground shadow-xl [&:popover-open]:flex"
        onBlur={(event) => {
          // Tab được phép tới Tải thêm/Thử lại; chỉ đóng khi focus thực sự rời danh sách.
          // Bấm lại nút chọn để onClick đóng; không đóng sớm ở blur rồi vô tình mở lại.
          if (
            event.relatedTarget !== buttonRef.current &&
            !event.currentTarget.contains(event.relatedTarget)
          )
            setOpen(false);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.stopPropagation();
            event.preventDefault();
            setOpen(false);
            buttonRef.current?.focus();
          }
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            const index = Math.max(
              0,
              Math.min(
                selectable.length - 1,
                active + (event.key === "ArrowDown" ? 1 : -1),
              ),
            );
            setActive(index);
            listRef.current
              ?.querySelector(`[data-index="${index}"]`)
              ?.scrollIntoView({ block: "nearest" });
          }
          if (
            event.key === "Enter" &&
            document.activeElement === searchRef.current
          ) {
            event.preventDefault();
            if (selectable[active] && !loading) choose(selectable[active]);
          }
        }}
      >
        <div className="relative shrink-0 border-b border-border p-2">
          <Search className="pointer-events-none absolute left-5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            ref={searchRef}
            aria-label={`Tìm ${label.toLocaleLowerCase("vi")}`}
            placeholder="Nhập mã hoặc tên..."
            value={query}
            aria-controls={controlId + "-list"}
            aria-activedescendant={
              selectable[active] ? `${controlId}-option-${active}` : undefined
            }
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(0);
              setActive(0);
              if (listRef.current) listRef.current.scrollTop = 0;
            }}
            className="h-10 w-full rounded border border-input bg-background pr-3 pl-9 text-sm outline-none focus:border-ring"
          />
        </div>
        <div
          ref={listRef}
          id={controlId + "-list"}
          role="listbox"
          aria-label={label}
          aria-busy={loading}
          className="min-h-0 flex-1 overflow-y-auto p-1"
          onScroll={(event) => {
            const node = event.currentTarget;
            if (node.scrollHeight - node.scrollTop - node.clientHeight < 40)
              more();
          }}
        >
          {selectable.map((option, index) => (
            <button
              key={option.value}
              id={`${controlId}-option-${index}`}
              data-index={index}
              type="button"
              tabIndex={-1}
              role="option"
              aria-selected={option.value === value}
              onMouseMove={() => setActive(index)}
              onClick={() => choose(option.value ? option : undefined)}
              className={
                "flex w-full items-center gap-2 rounded px-3 py-2 text-left text-sm " +
                (index === active ? "bg-primary/10" : "hover:bg-muted")
              }
            >
              <span className="min-w-0 flex-1">
                <span className="block break-words">{option.label}</span>
                {option.detail && (
                  <span className="block text-xs text-muted-foreground">
                    {option.detail}
                  </span>
                )}
              </span>
              {option.value === value && <Check className="size-4 shrink-0" />}
            </button>
          ))}
          {!loading && !error && !visible.length && (
            <p role="status" className="p-3 text-sm text-muted-foreground">
              Không có kết quả.
            </p>
          )}
          {loading && (
            <p
              role="status"
              className="flex items-center gap-2 p-3 text-sm text-muted-foreground"
            >
              <LoaderCircle className="size-4 animate-spin" />
              Đang tìm...
            </p>
          )}
          {error && (
            <div role="alert" className="p-3 text-sm">
              <p className="text-destructive">{error}</p>
              <button
                type="button"
                className="mt-2 underline"
                onClick={() => setRetry((current) => current + 1)}
              >
                Thử lại
              </button>
            </div>
          )}
          {hasNext && !loading && !error && (
            <button
              type="button"
              className="w-full rounded p-2 text-sm text-primary hover:bg-muted"
              onClick={more}
            >
              Tải thêm
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// employee.id là ID hồ sơ nhân viên, khác ID tài khoản. Chỉ nhãn hiển thị dùng mã và họ tên.
// Không thêm phòng ban giả khi API không trả thông tin phân công.
export function employeeOption(
  employee: EmployeeReference & {
    department?: EmployeeRecord["department"];
    position?: EmployeeRecord["position"];
  },
): SelectOption {
  return {
    value: String(employee.id),
    label: `${employee.employeeCode} — ${employee.fullName}`,
    detail:
      [employee.department?.name, employee.position?.name]
        .filter(Boolean)
        .join(" · ") || undefined,
  };
}

// Tìm nhân viên qua API hiện có, mỗi trang 20 mục; bộ lọc trạng thái và loại chính nhân viên
// chỉ dùng tại nơi đã có quy tắc đó, không thay quyền xem hay kiểm tra nghiệp vụ khi lưu.
export function EmployeeSelect({
  employmentStatus,
  excludeId,
  ...props
}: Omit<Props, "loadOptions"> & {
  employmentStatus?: EmploymentStatus;
  excludeId?: string;
}) {
  const load = useCallback<Loader>(
    async (query, page, signal) => {
      const result = await fetchEmployees(
        {
          q: query,
          employmentStatus,
          page,
          size: 20,
          sortBy: "employeeCode",
          sortDirection: "asc",
        },
        signal,
      );
      return {
        options: result.content
          .filter((item) => String(item.id) !== excludeId)
          .map(employeeOption),
        hasNext: result.hasNext,
      };
    },
    [employmentStatus, excludeId],
  );
  return <SearchableSelect {...props} loadOptions={load} />;
}
