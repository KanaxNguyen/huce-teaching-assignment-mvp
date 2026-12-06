import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PrecheckPanel, ScenarioDialog } from "../src/features/dashboard/resolution-tools";
import { api } from "../src/services/api";

vi.mock("../src/services/api", () => ({ api: { scenarios: vi.fn(), applyScenario: vi.fn() } }));
afterEach(cleanup);

const ladder = [1, 2, 3, 4, 5].map((level) => ({ level, approver: `Cấp ${level}`, label: "", description: "" }));
const consentOption = { lecturer_id: 7, lecturer_name: "GV A", lecturer_code: "A", department: null, load: { classes: 3, credits: 9 }, bends: ["đăng ký bận cứng"], moves: [], note: null };

it("requires a named approver and a reason before bending a rule", async () => {
  vi.mocked(api.scenarios).mockResolvedValue({
    preview_token: "qa-preview",
    class: { id: 1, class_code: "L1", course_code: "C", course_name: "Giải tích", credits: 3, current_lecturer_id: null, sessions: [] },
    scenarios: [
      { key: "consent", level: 2, authority: { approver: "Trưởng bộ môn + giảng viên đồng ý", label: "", description: "" }, title: "Xin giảng viên dạy ngoài nguyện vọng", summary: "", options: [consentOption], available: true },
      { key: "escalate", level: 5, authority: { approver: "Phòng Đào tạo", label: "", description: "" }, title: "Chuyển Phòng Đào tạo xử lý", summary: "", options: [], available: true },
    ],
    recommended: "consent", why_blocked: [], authority_ladder: ladder,
  });
  vi.mocked(api.applyScenario).mockResolvedValue({ applied: true });
  const onApplied = vi.fn();
  render(<ScenarioDialog classId={1} semesterId={9} focusLecturerId={7} onClose={vi.fn()} onApplied={onApplied} onMerge={vi.fn()} />);
  const apply = await screen.findByRole("button", { name: "Áp dụng" });
  expect(apply).toBeDisabled();
  fireEvent.change(screen.getByPlaceholderText("Họ tên người phê duyệt"), { target: { value: "TBM Toán" } });
  fireEvent.change(screen.getByPlaceholderText(/GV đã đồng ý/), { target: { value: "GV đồng ý qua email" } });
  expect(apply).toBeDisabled();
  fireEvent.click(screen.getByRole("checkbox", { name: /đồng ý/i }));
  fireEvent.click(apply);
  await waitFor(() => expect(api.applyScenario).toHaveBeenCalledWith(1, 9, expect.objectContaining({ scenario: "consent", lecturer_id: 7, approver: "TBM Toán", reason: "GV đồng ý qua email", lecturer_consent: true, preview_token: "qa-preview" })));
  expect(onApplied).toHaveBeenCalled();
});

it("states the proven minimum of unassigned classes and marks short slots", () => {
  render(<PrecheckPanel loading={false} onRefresh={vi.fn()} onOpenClass={vi.fn()} report={{
    status: "warning", can_run: true, estimated_min_unassigned: 2, shortages: [], stats: {},
    items: [{ code: "SLOT_SHORTAGE", severity: "warning", title: "Thứ 3 tiết 4–6: thiếu 1 giảng viên", detail: "", class_ids: [1], class_codes: ["L1"], suggestion: null }],
    heatmap: [{ weekday: 3, block: 1, demand: 3, capable: 2, deficit: 1 }],
  }} />);
  expect(screen.getByText(/ít nhất 2 lớp không xếp được/)).toBeInTheDocument();
  expect(screen.getByTitle(/T3 Ca 2: 3 lớp cùng lúc, 2 giảng viên đủ điều kiện, thiếu 1/)).toHaveTextContent("−1");
});

it("shows the actual conflict and prepares an editable request without assigning the class", async () => {
  vi.mocked(api.scenarios).mockResolvedValue({
    preview_token: "qa-preview",
    class: { id: 2, class_code: "69CLC2", course_code: "391912", course_name: "Toán 6", credits: 2, current_lecturer_id: null,
      sessions: [{ weekday: 3, start_period: 4, end_period: 6, room: "406.H1", active_weeks: [1, 2, 4] }] },
    scenarios: [
      { key: "escalate", level: 5, authority: { approver: "Phòng Đào tạo", label: "", description: "" },
        title: "Chuyển Phòng Đào tạo xử lý", summary: "", options: [], available: true },
    ],
    recommended: "escalate",
    why_blocked: [],
    qualified_conflicts: [{ lecturer: "Giảng viên A", overlaps: [
      { class_id: 1, class_code: "69CLC1", weekday: 3, periods: "4–6", overlapping_weeks: [1, 4] },
    ] }],
    authority_ladder: ladder,
  });
  vi.mocked(api.applyScenario).mockClear().mockResolvedValue({ applied: true });
  render(<ScenarioDialog classId={2} semesterId={9} onClose={vi.fn()} onApplied={vi.fn()} onMerge={vi.fn()} />);
  expect(await screen.findByText(/trùng với 69CLC1/)).toBeVisible();
  const draft = screen.getByRole("textbox", { name: "Nội dung đề nghị Phòng Đào tạo" });
  expect((draft as HTMLTextAreaElement).value).toContain("Phòng Đào tạo");
  expect((draft as HTMLTextAreaElement).value).toContain("69CLC1 · Thứ 3 tiết 4–6, tuần 1, 4");
  const submit = screen.getByRole("button", { name: "Chuyển xử lý" });
  expect(api.applyScenario).not.toHaveBeenCalled();
  fireEvent.change(draft, { target: { value: " " } });
  expect(submit).toBeDisabled();
  fireEvent.change(draft, { target: { value: "Nhờ kiểm tra giờ và phòng cho lớp 69CLC2." } });
  fireEvent.click(submit);
  await waitFor(() => expect(api.applyScenario).toHaveBeenCalledWith(
    2, 9, expect.objectContaining({ scenario: "escalate", lecturer_id: undefined, reason: "Nhờ kiểm tra giờ và phòng cho lớp 69CLC2." }),
  ));
});
