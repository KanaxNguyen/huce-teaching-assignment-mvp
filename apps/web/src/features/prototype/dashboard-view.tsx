"use client";

import { useWorkspaceDisplay } from "./workspace-context";

import { useEffect, useState } from "react";
import { ArrowDownRight, ArrowRight, ArrowUpRight, BookOpen, CalendarDays, CheckCheck, ChevronRight, CircleAlert, Clock3, MapPin, Sparkles, TriangleAlert, Users } from "lucide-react";
import { type Course, type Screen, hasCollision } from "./data";
import { Avatar, CardHeading } from "./ui";

function Counter({ value }: { value: number }) {
  const [shown, setShown] = useState(value);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    const start = performance.now();
    function tick(now: number) {
      const progress = Math.min((now - start) / 800, 1);
      setShown(Math.round(value * (1 - Math.pow(1 - progress, 3))));
      if (progress < 1) frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <span>{shown.toLocaleString("vi-VN")}</span>;
}

function Sparkline({ index }: { index: number }) {
  const paths = ["M0 37L10 32L20 34L30 25L40 28L50 15L60 20L70 10L80 14L92 3", "M0 38L10 35L20 26L30 30L40 22L50 25L60 13L70 17L80 9L92 4", "M0 8L10 12L20 9L30 22L40 19L50 30L60 25L70 34L80 29L92 38", "M0 10L10 19L20 15L30 30L40 24L50 27L60 35L70 28L80 36L92 37"];
  return <svg className="sparkline" viewBox="0 0 94 44" fill="none" aria-hidden="true"><path d={`${paths[index]}L92 44L0 44Z`} fill="currentColor" opacity=".07" /><path d={paths[index]} stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" /></svg>;
}

function CampusDrawing() {
  return <svg className="campus-drawing" viewBox="0 0 420 150" fill="none" aria-hidden="true"><circle cx="290" cy="63" r="96" stroke="currentColor" opacity=".1" /><circle cx="290" cy="63" r="123" stroke="currentColor" opacity=".08" /><path d="M54 139H390M94 137V67L186 42L274 67V137M186 42V136M94 67H274M88 73H280M109 80H169V137H109ZM202 80H260V137H202ZM72 138V88H94M274 88H335V138M335 98H365V138M155 47V28H215V49M151 28H219M160 27V21H210V27" stroke="currentColor" strokeWidth="1.3" opacity=".55" /><path d="M185 21V5M185 5L211 9L185 14" stroke="currentColor" opacity=".8" />{[0,1,2,3].map(row => <g key={row}>{[0,1,2].map(col => <g key={col}><rect x={116+col*18} y={83+row*13} width="9" height="7" stroke="currentColor" opacity=".35" /><rect x={208+col*18} y={83+row*13} width="9" height="7" stroke="currentColor" opacity=".35" /><rect x={283+col*15} y={95+row*10} width="7" height="5" stroke="currentColor" opacity=".3" /></g>)}</g>)}<path d="M63 138V114M63 125C35 117 48 94 62 105C71 83 91 107 73 120M353 138V118M353 128C337 119 341 104 351 110C359 98 373 118 360 125" stroke="currentColor" opacity=".45" /></svg>;
}

export function DashboardView({ courses, navigate, onCourse, onWarnings, recent }: { courses: Course[]; navigate: (screen: Screen) => void; onCourse: (course: Course) => void; onWarnings: () => void; recent: string[] }) {
  const { facultyColor, getLecturer, lecturerLoad, lecturers, periodTimes, live, semesterName, currentWeek } = useWorkspaceDisplay();
  const assigned = courses.filter(c => c.lecturerId !== null).length;
  const waiting = courses.filter(c => c.lecturerId === null).length;
  const conflicts = courses.filter(c => c.status === "Xung đột").length;
  const approved = courses.filter(c => c.status === "Đã duyệt").length;
  const now = live ? new Date() : new Date("2026-11-07T08:00:00+07:00");
  const todayIndex = ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"].indexOf(new Intl.DateTimeFormat("en-US",{weekday:"short",timeZone:"Asia/Ho_Chi_Minh"}).format(now));
  const todayLabel = new Intl.DateTimeFormat("vi-VN",{weekday:"long",day:"2-digit",month:"2-digit",timeZone:"Asia/Ho_Chi_Minh"}).format(now);
  const today = courses.flatMap(c => c.meetings?.length ? c.meetings.map((meeting,meetingIndex)=>({...c,...meeting,meetingIndex})) : [c]).filter(c => c.day === todayIndex && (!live || c.weeks.includes(currentWeek)));

  const collisions = courses.filter(c => hasCollision(c,courses));
  const overloaded = lecturers.filter(p => lecturerLoad(p,courses)>p.max);
  const clashPerson = getLecturer(collisions[0]?.lecturerId ?? null);
  const clashRoom = collisions[0]?.room;
  const percent = courses.length ? Math.round(approved / courses.length * 100) : 0;
  const kpis = [
    { label: "Tổng lớp học phần", value: courses.length, change: "+16,7%", note: "so với học kỳ trước", icon: BookOpen, color: "blue" },
    { label: "Đã phân công", value: assigned, change: "+18,2%", note: "so với học kỳ trước", icon: CheckCheck, color: "teal" },
    { label: "Chưa phân công", value: waiting, change: "−33,3%", note: "so với tuần trước", icon: Clock3, color: "orange" },
    { label: "Xung đột cần xử lý", value: conflicts, change: "−50,0%", note: "so với tuần trước", icon: TriangleAlert, color: "pink" },
  ];
  const facultyProgress = Object.entries(facultyColor).map(([name,color]) => { const items = courses.filter(c => c.faculty === name); return {name,color,value:items.length ? Math.round(items.filter(c => c.status === "Đã duyệt").length/items.length*100) : 0}; });
  return <div className="dashboard-content page-enter">
    <section className="welcome-banner"><div className="welcome-copy"><span className="banner-eyebrow"><span className="live-dot" />KHÔNG GIAN ĐIỀU PHỐI GIẢNG DẠY</span><h2>Cùng kiến tạo một học kỳ suôn sẻ.</h2><p>Mỗi lịch dạy được kết nối. Mỗi giờ học được sẵn sàng.</p></div><CampusDrawing /><div className="banner-semester"><span>HỌC KỲ HIỆN TẠI</span><strong>{semesterName}</strong><span className="semester-live">Đang diễn ra<ArrowUpRight size={13} /></span></div></section>
    <section className="kpi-grid" aria-label="Thống kê tổng quan">{kpis.map((item,index) => <button key={item.label} className={`glass kpi-card kpi-${item.color}`} onClick={() => index === 3 ? onWarnings() : navigate("assignments")}><div className="kpi-label">{item.label}<span className={`kpi-icon tone-${item.color}`}><item.icon size={17} /></span></div><div className="kpi-number"><Counter value={item.value} />{!live&&<Sparkline index={index} />}</div><div className="kpi-foot"><span className="trend">{index < 2 ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}{live?"Đã đồng bộ":item.change}</span><span>{live?"theo học kỳ đang chọn":item.note}</span></div></button>)}</section>
    <div className="dashboard-main-grid">
      <section className="glass today-card"><CardHeading eyebrow={todayLabel.toUpperCase()} title="Lịch dạy hôm nay" action="Xem lịch tuần" onAction={() => navigate("timetable")} /><div className="today-summary"><span className="live-dot" />{today.length} lớp học phần<span className="summary-divider" />{live?`${today.filter(c=>c.lecturerId!==null).length} lớp đã có giảng viên`:`${today.reduce((total,c)=>total+c.students,0)} sinh viên`}<span className="today-date"><CalendarDays size={14} />{now.toLocaleDateString("vi-VN",{day:"2-digit",month:"2-digit",timeZone:"Asia/Ho_Chi_Minh"})}</span></div><div className="today-timeline">{today.map((course, i) => { const person = getLecturer(course.lecturerId); return <button className="timeline-row" key={`${course.id}-${course.meetingIndex??0}`} onClick={() => onCourse(course)}><div className="timeline-time"><strong>{periodTimes[course.period-1]}</strong><span>Tiết {course.period}–{course.period+course.duration-1}</span></div><div className={`timeline-node node-${facultyColor[course.faculty]}`} /><div className={`timeline-course tone-${facultyColor[course.faculty]}`}><div className="timeline-course-title"><strong>{course.name}</strong><span>{!live&&i===0 ? "Sắp diễn ra" : course.code}</span></div><div className="timeline-course-meta"><span><Users size={12} />{person ? `${person.title} ${person.name}` : "Chưa phân công"}</span><span><MapPin size={12} />{course.room}</span></div></div></button>; })}</div><div className="card-footer"><span className="stacked-avatars">{lecturers.slice(0,3).map(person => <Avatar key={person.id} person={person} small />)}</span><span>Một ngày mới, những kết nối mới.</span><Sparkles size={15} /></div></section>
      <section className="glass progress-card"><CardHeading eyebrow="TIẾN ĐỘ HỌC KỲ" title="Sẵn sàng lên lớp" /><div className="progress-card-body"><div className="donut-wrap"><svg viewBox="0 0 180 180" role="img" aria-label={`${percent}% lớp đã duyệt`}><circle className="donut-track" cx="90" cy="90" r="72" fill="none" strokeWidth="13" /><circle className="donut-progress" cx="90" cy="90" r="72" fill="none" strokeWidth="13" strokeLinecap="round" strokeDasharray={`${percent*4.524} 452.4`} transform="rotate(-90 90 90)" /></svg><div className="donut-label"><strong><Counter value={percent} /><small>%</small></strong><span>đã được duyệt</span></div></div><div className="faculty-progress">{facultyProgress.map(f => <div key={f.name} className="faculty-progress-item"><div><span><i className={`dot dot-${f.color}`} />{f.name}</span><strong>{f.value}%</strong></div><div className="track"><span className={`fill-${f.color}`} style={{width:`${f.value}%`}} /></div></div>)}</div></div><div className="progress-note"><span className="soft-icon"><CheckCheck size={16} /></span><p><strong>{approved}/{courses.length} lớp học phần</strong> đã sẵn sàng cho học kỳ mới.</p><ArrowUpRight size={16} /></div></section>
    </div>
    <div className="dashboard-bottom-grid">
      <section className="glass warnings-card"><CardHeading title="Cảnh báo ràng buộc" /><div className="warning-row"><span className="warning-symbol danger"><TriangleAlert size={17} /></span><div><strong>Trùng giờ giảng viên</strong><p>{collisions.length ? `${collisions.length} lớp · ${clashPerson?.name ?? "Cần rà soát"}` : "Không có lớp trùng giờ"}</p></div><button className="warning-action" onClick={onWarnings}>Xử lý<ChevronRight size={13} /></button></div><div className="warning-row"><span className="warning-symbol warning"><Clock3 size={17} /></span><div><strong>Vượt giờ chuẩn</strong><p>{overloaded.length ? `${overloaded[0].name} · ${lecturerLoad(overloaded[0],courses)}/${overloaded[0].max} ${overloaded[0].unit??"giờ"}` : "Quỹ giờ đã được cân đối"}</p></div><button className="warning-action" onClick={() => navigate("lecturers")}>Xem<ChevronRight size={13} /></button></div><div className="warning-row"><span className="warning-symbol danger"><CircleAlert size={17} /></span><div><strong>Trùng phòng học</strong><p>{clashRoom ? `${clashRoom} · Thứ 2, tiết 2–3` : "Không có phòng trùng lịch"}</p></div><button className="warning-action" onClick={() => navigate("timetable")}>Xử lý<ChevronRight size={13} /></button></div><button className="card-bottom-link" onClick={onWarnings}>Kiểm tra tất cả ràng buộc<ArrowRight size={14} /></button></section>
      <section className="glass workload-card"><CardHeading title="Tải giảng viên" action="Chi tiết" onAction={() => navigate("lecturers")} /><div className="chart-subtitle"><span>{live?"Tín chỉ / học kỳ":"Giờ chuẩn / học kỳ"}</span><span>{live?"Theo định mức giảng viên":"Mức chuẩn: 270 giờ"}</span></div><div className="workload-chart">{[...lecturers].sort((a,b)=>b.hours-a.hours).slice(0,4).map(person => <div className="workload-row" key={person.id}><span>{person.name.split(" ").slice(-2).join(" ")}</span><div className="track"><span className={`fill-${person.color}`} style={{width:`${lecturerLoad(person,courses)/Math.max(person.max,1)*100}%`}} /></div><strong>{lecturerLoad(person,courses)}</strong></div>)}</div><div className="chart-axis"><span>0</span><span>{live?8:90}</span><span>{live?16:180}</span><span>{live?24:270}</span></div><p className="chart-caption"><i className="dot dot-teal" />Phân bổ hợp lý, đồng hành hiệu quả.</p></section>
      <section className="glass activity-card"><CardHeading title="Hoạt động gần đây" /><div className="activity-list">{[...recent.map(text=>({text,time:live?"Đã ghi nhận":"Vừa xong",color:"teal"})),...(!live?[{text:"Cô Lan đã duyệt phân công khoa Xây dựng",time:"10 phút trước",color:"blue"},{text:"TS. Trần Thị Mai cập nhật nguyện vọng",time:"28 phút trước",color:"purple"},{text:"Đã đồng bộ thời khóa biểu tuần 10",time:"45 phút trước",color:"teal"}]:[])].slice(0,3).map((activity,i) => <div className="activity-row" key={`${activity.text}-${i}`}><span className={`activity-dot dot-${activity.color}`} /><div><p>{activity.text}</p><span>{activity.time}</span></div></div>)}</div><div className="activity-status"><span className="live-dot" />Dữ liệu đã được cập nhật</div></section>
    </div>
    <footer className="workspace-footer"><span>HUCE TIMETABLE<span className="footer-divider">/</span>Kết nối tri thức, kiến tạo tương lai.</span><span>Thiết kế cho những người làm giáo dục <span className="tiny-star">✦</span></span></footer>
  </div>;
}
