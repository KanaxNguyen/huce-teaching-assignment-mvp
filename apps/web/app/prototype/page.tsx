import type { Metadata } from "next";
import { ConnectedTimetableApp } from "@/src/features/prototype/connected-app";

export const metadata: Metadata = {
  title: "HUCE Timetable · Không gian điều phối giảng dạy",
  description: "Không gian quản lý phân công giảng dạy và thời khóa biểu HUCE kết nối dữ liệu học kỳ.",
};

export default function PrototypePage() {
  return <ConnectedTimetableApp />;
}
