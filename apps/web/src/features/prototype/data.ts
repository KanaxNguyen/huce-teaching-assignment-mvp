export type Screen = "dashboard" | "timetable" | "assignments" | "lecturers";
export type Faculty = string;
export type Status = "Đã duyệt" | "Chờ" | "Xung đột";
export type Lecturer = { id: number; name: string; title: string; faculty: Faculty; initials: string; color: string; hours: number; max: number; subjects: string[]; email: string; measured?: boolean; unit?: string };
export type Course = { id: number; name: string; code: string; classCode: string; credits: number; students: number; faculty: Faculty; lecturerId: number | null; status: Status; day: number; period: number; duration: number; room: string; weeks: number[]; locked?: boolean; courseId?: number; meetingIndex?: number; startDate?: string; endDate?: string; meetings?: Array<{day:number;period:number;duration:number;room:string;weeks:number[];startDate?:string;endDate?:string}> };

export const faculties: Faculty[] = ["Xây dựng", "Kiến trúc", "Cầu đường", "Cấp thoát nước", "CNTT"];
export const facultyColor: Record<Faculty, string> = { "Xây dựng": "blue", "Kiến trúc": "purple", "Cầu đường": "orange", "Cấp thoát nước": "teal", "CNTT": "pink" };
export const days = ["Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7", "Chủ nhật"];
export const periodTimes = ["07:00", "07:55", "08:50", "09:50", "10:45", "11:40", "13:00", "13:55", "14:50", "15:50", "16:45", "17:40"];
export const lecturers: Lecturer[] = [
  { id: 1, name: "Nguyễn Văn Minh", title: "PGS.TS.", faculty: "Xây dựng", initials: "NM", color: "blue", hours: 216, max: 270, subjects: ["Sức bền vật liệu", "Cơ học kết cấu"], email: "minhnv@huce.edu.vn" },
  { id: 2, name: "Trần Thị Mai", title: "TS.", faculty: "Kiến trúc", initials: "TM", color: "purple", hours: 186, max: 270, subjects: ["Cơ sở kiến trúc", "Thiết kế kiến trúc"], email: "maitt@huce.edu.vn" },
  { id: 3, name: "Lê Hoàng Nam", title: "TS.", faculty: "Cầu đường", initials: "LN", color: "orange", hours: 244, max: 270, subjects: ["Thiết kế đường ô tô", "Cơ học đất"], email: "namlh@huce.edu.vn" },
  { id: 4, name: "Phạm Thu Hà", title: "ThS.", faculty: "CNTT", initials: "PH", color: "pink", hours: 165, max: 270, subjects: ["Lập trình Python", "Tin học đại cương"], email: "hapt@huce.edu.vn" },
  { id: 5, name: "Vũ Đức Thành", title: "TS.", faculty: "Cấp thoát nước", initials: "VT", color: "teal", hours: 198, max: 270, subjects: ["Thủy lực", "Cấp thoát nước"], email: "thanhvd@huce.edu.vn" },
  { id: 6, name: "Đỗ Quang Huy", title: "TS.", faculty: "Xây dựng", initials: "DH", color: "blue", hours: 150, max: 270, subjects: ["Sức bền vật liệu", "Cơ học kết cấu"], email: "huydq@huce.edu.vn" },
  { id: 7, name: "Nguyễn Ngọc Anh", title: "ThS.", faculty: "Kiến trúc", initials: "NA", color: "purple", hours: 142, max: 270, subjects: ["Cơ sở kiến trúc", "Thiết kế kiến trúc"], email: "anhnn@huce.edu.vn" },
  { id: 8, name: "Bùi Thanh Tùng", title: "PGS.TS.", faculty: "Cầu đường", initials: "BT", color: "orange", hours: 282, max: 270, subjects: ["Thiết kế đường ô tô", "Cơ học đất"], email: "tungbt@huce.edu.vn" },
];
const allWeeks = Array.from({ length: 16 }, (_, i) => i + 1);
export const initialCourses: Course[] = [
  { id: 1, name: "Sức bền vật liệu", code: "CTR301", classCode: "71XD1", credits: 3, students: 52, faculty: "Xây dựng", lecturerId: 1, status: "Đã duyệt", day: 0, period: 1, duration: 3, room: "P.301-A2", weeks: allWeeks },
  { id: 2, name: "Cơ sở kiến trúc", code: "ARC201", classCode: "71KT2", credits: 3, students: 40, faculty: "Kiến trúc", lecturerId: 2, status: "Đã duyệt", day: 1, period: 2, duration: 3, room: "P.402-A1", weeks: allWeeks },
  { id: 3, name: "Thiết kế đường ô tô", code: "RDE302", classCode: "70CD1", credits: 4, students: 48, faculty: "Cầu đường", lecturerId: 3, status: "Đã duyệt", day: 2, period: 1, duration: 3, room: "P.201-A3", weeks: allWeeks },
  { id: 4, name: "Lập trình Python", code: "CSE202", classCode: "71IT1", credits: 3, students: 60, faculty: "CNTT", lecturerId: 4, status: "Đã duyệt", day: 3, period: 2, duration: 3, room: "P.503-A1", weeks: allWeeks },
  { id: 5, name: "Thủy lực", code: "WRE201", classCode: "71CTN1", credits: 3, students: 45, faculty: "Cấp thoát nước", lecturerId: 5, status: "Đã duyệt", day: 4, period: 1, duration: 3, room: "P.302-A2", weeks: allWeeks },
  { id: 6, name: "Cơ học kết cấu", code: "CTR302", classCode: "70XD2", credits: 3, students: 55, faculty: "Xây dựng", lecturerId: 1, status: "Đã duyệt", day: 0, period: 7, duration: 3, room: "P.305-A2", weeks: allWeeks },
  { id: 7, name: "Thiết kế kiến trúc", code: "ARC305", classCode: "70KT1", credits: 4, students: 35, faculty: "Kiến trúc", lecturerId: 2, status: "Chờ", day: 2, period: 7, duration: 4, room: "P.402-A1", weeks: allWeeks },
  { id: 8, name: "Cấp thoát nước", code: "WRE303", classCode: "70CTN2", credits: 3, students: 42, faculty: "Cấp thoát nước", lecturerId: 5, status: "Đã duyệt", day: 1, period: 8, duration: 3, room: "P.301-A2", weeks: allWeeks },
  { id: 9, name: "Tin học đại cương", code: "CSE101", classCode: "72IT2", credits: 2, students: 65, faculty: "CNTT", lecturerId: 4, status: "Đã duyệt", day: 4, period: 7, duration: 3, room: "P.503-A1", weeks: allWeeks },
  { id: 10, name: "Cơ học đất", code: "GEO301", classCode: "70CD3", credits: 3, students: 50, faculty: "Cầu đường", lecturerId: 8, status: "Xung đột", day: 3, period: 8, duration: 3, room: "P.201-A3", weeks: allWeeks },
  { id: 11, name: "Sức bền vật liệu", code: "CTR301", classCode: "71XD3", credits: 3, students: 50, faculty: "Xây dựng", lecturerId: null, status: "Chờ", day: 5, period: 1, duration: 3, room: "P.301-A2", weeks: allWeeks },
  { id: 12, name: "Cơ học kết cấu", code: "CTR302", classCode: "70XD4", credits: 3, students: 48, faculty: "Xây dựng", lecturerId: 1, status: "Xung đột", day: 0, period: 2, duration: 3, room: "P.301-A2", weeks: allWeeks },
  { id: 13, name: "Cơ sở kiến trúc", code: "ARC201", classCode: "71KT3", credits: 3, students: 42, faculty: "Kiến trúc", lecturerId: 7, status: "Đã duyệt", day: 5, period: 4, duration: 3, room: "P.402-A1", weeks: allWeeks },
  { id: 14, name: "Thủy lực", code: "WRE201", classCode: "71CTN3", credits: 3, students: 46, faculty: "Cấp thoát nước", lecturerId: 5, status: "Chờ", day: 5, period: 7, duration: 3, room: "P.302-A2", weeks: allWeeks },
];

export function getLecturer(id: number | null) { return lecturers.find(person => person.id === id); }
export function normalize(text: string) { return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase(); }
export function lecturerLoad(person: Lecturer, courses: Course[]) {
  if (person.measured) return person.hours;
  const sum = (items: Course[]) => items.filter(c => c.lecturerId === person.id).reduce((total,c) => total+c.credits*15,0);
  return person.hours + sum(courses) - sum(initialCourses);
}
export function hasCollision(course: Course, all: Course[]) {
  return all.some(other => other.id !== course.id && other.day === course.day && other.period < course.period + course.duration && course.period < other.period + other.duration && course.weeks.some(week => other.weeks.includes(week)) && (other.room === course.room || (!!course.lecturerId && other.lecturerId === course.lecturerId) || other.classCode === course.classCode));
}
