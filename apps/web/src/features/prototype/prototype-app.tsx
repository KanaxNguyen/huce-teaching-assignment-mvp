"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowDownToLine, ArrowRight, Bell, BookOpen, CalendarDays, Check, ChevronDown, ChevronRight, CircleHelp, Command, GraduationCap, LayoutDashboard, Menu, Moon, PanelLeftClose, Plus, RefreshCw, Search, Settings2, ShieldCheck, Sparkles, Sun, TriangleAlert, Users, X } from "lucide-react";
import { type Course, type Lecturer, type Screen, days, getLecturer, hasCollision, initialCourses, lecturerLoad, normalize } from "./data";
import { DashboardView } from "./dashboard-view";
import { TimetableView } from "./timetable-view";
import { AssignmentsView } from "./assignments-view";
import { LecturersView } from "./lecturers-view";
import { AssignDialog, CourseDetail } from "./course-dialogs";
import { EmptyState, LoadingSkeleton, Overlay, StatusChip } from "./ui";
import "./prototype.css";

const navigation = [
  { id: "dashboard" as const, title: "Tổng quan", icon: LayoutDashboard },
  { id: "timetable" as const, title: "Thời khóa biểu", icon: CalendarDays },
  { id: "assignments" as const, title: "Phân công giảng dạy", icon: BookOpen },
  { id: "lecturers" as const, title: "Giảng viên", icon: Users },
];
const titles: Record<Screen,{title:string;subtitle:string;eyebrow:string}> = {
  dashboard:{title:"Xin chào, cô Lan",subtitle:"Một góc nhìn trọn vẹn cho một học kỳ suôn sẻ.",eyebrow:"TỔNG QUAN HỌC KỲ"},
  timetable:{title:"Thời khóa biểu",subtitle:"Kết nối giảng viên, lớp học và những giờ giảng hiệu quả.",eyebrow:"KHÔNG GIAN LỊCH DẠY"},
  assignments:{title:"Phân công giảng dạy",subtitle:"Đúng chuyên môn. Cân bằng quỹ giờ. Sẵn sàng lên lớp.",eyebrow:"ĐIỀU PHỐI ĐÀO TẠO"},
  lecturers:{title:"Đội ngũ giảng viên",subtitle:"Những người truyền cảm hứng, kiến tạo tri thức.",eyebrow:"CON NGƯỜI HUCE"},
};

function Brand({ compact = false }: { compact?: boolean }) {
  return <div className="brand"><span className="brand-symbol"><svg viewBox="0 0 40 40" fill="none" aria-hidden="true"><path d="M8 29V14L20 8L32 14V29M5 31H35M11 15H29M14 16V28M20 16V28M26 16V28" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" /><path d="M18 5H22M20 5V9" stroke="currentColor" strokeWidth="1.4" /></svg></span>{!compact&&<span className="brand-type"><strong>HUCE<span>Timetable</span></strong><small>KẾT NỐI · ĐỒNG BỘ · KIẾN TẠO</small></span>}</div>;
}

export function TimetablePrototype() {
  const [screen,setScreen]=useState<Screen>("dashboard");
  const [courses,setCourses]=useState<Course[]>(initialCourses);
  const [dark,setDark]=useState(false);
  const [collapsed,setCollapsed]=useState(false);
  const [mobileMenu,setMobileMenu]=useState(false);
  const [loading,setLoading]=useState(true);
  const [semester,setSemester]=useState("HK1 2026–2027");
  const [week,setWeek]=useState(10);
  const [faculty,setFaculty]=useState("all");
  const [assignmentStatus,setAssignmentStatus]=useState("all");
  const [selected,setSelected]=useState<number[]>([]);
  const [courseId,setCourseId]=useState<number|null>(null);
  const [assignIds,setAssignIds]=useState<number[]|null>(null);
  const [picker,setPicker]=useState(false);
  const [command,setCommand]=useState(false);
  const [commandSearch,setCommandSearch]=useState("");
  const [noticeOpen,setNoticeOpen]=useState(false);
  const [unread,setUnread]=useState(true);
  const [help,setHelp]=useState(false);
  const [profile,setProfile]=useState(false);
  const [role,setRole]=useState("Phòng Đào tạo");
  const [recent,setRecent]=useState<string[]>([]);
  const [toast,setToast]=useState<{text:string;error:boolean}|null>(null);
  const toastTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const loadingTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const mainRef=useRef<HTMLElement>(null);
  const currentCourse=courses.find(c=>c.id===courseId);

  useEffect(()=>{
    try{setDark(localStorage.getItem("huce-prototype-theme-v1")==="dark");}catch{/* Theme remains available when browser storage is disabled. */}
    const fromHash=()=>{const hash=window.location.hash.slice(1);if(navigation.some(n=>n.id===hash))setScreen(hash as Screen);};
    fromHash();window.addEventListener("hashchange",fromHash);
    const timer=setTimeout(()=>setLoading(false),650);
    return()=>{window.removeEventListener("hashchange",fromHash);clearTimeout(timer);if(toastTimer.current)clearTimeout(toastTimer.current);if(loadingTimer.current)clearTimeout(loadingTimer.current);};
  },[]);
  useEffect(()=>{
    const keydown=(e:KeyboardEvent)=>{if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==="k"){e.preventDefault();if(document.querySelector(".overlay")&&!document.querySelector(".command-dialog"))return;setCommand(v=>!v);setCommandSearch("");}if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==="b"&&!document.querySelector(".overlay")){e.preventDefault();setCollapsed(v=>!v);}};
    window.addEventListener("keydown",keydown);return()=>window.removeEventListener("keydown",keydown);
  },[]);
  const notify=useCallback((text:string,error=false)=>{if(toastTimer.current)clearTimeout(toastTimer.current);setToast({text,error});toastTimer.current=setTimeout(()=>setToast(null),error?6500:4000);},[]);
  function navigate(next:Screen){setScreen(next);window.location.hash=next;setMobileMenu(false);setSelected([]);mainRef.current?.focus();window.scrollTo({top:0,behavior:"instant"});}
  function toggleTheme(){const next=!dark;setDark(next);try{localStorage.setItem("huce-prototype-theme-v1",next?"dark":"light");}catch{/* No storage is required to use the theme switch. */}}
  function openAssign(ids:number[]){setCourseId(null);setPicker(false);setAssignIds(ids);}
  function addActivity(text:string){setRecent(prev=>[text,...prev].slice(0,4));}
  function moveCourse(course:Course,day:number,period:number){
    const moved={...course,day,period};
    if(period+course.duration-1>12||hasCollision(moved,courses)){notify("Không thể đổi lịch: trùng giảng viên, phòng học hoặc vượt tiết 12.",true);return;}
    setCourses(previous=>previous.map(c=>c.id===course.id?{...moved,status:moved.lecturerId?"Đã duyệt":"Chờ"}:c));
    notify(`Đã chuyển ${course.classCode} sang ${days[day]}, tiết ${period}–${period+course.duration-1}.`);
    addActivity(`Đã điều chỉnh lịch lớp ${course.classCode}`);setCourseId(null);
  }
  function confirmAssignment(ids:number[],person:Lecturer){
    const next=courses.map(c=>ids.includes(c.id)?{...c,lecturerId:person.id,status:"Đã duyệt" as const}:c);
    const targets=next.filter(c=>ids.includes(c.id));
    if(targets.some(c=>!person.subjects.includes(c.name)||hasCollision(c,next))||lecturerLoad(person,next)>person.max){notify("Chưa thể phân công: cần kiểm tra chuyên môn, trùng lịch hoặc định mức giờ.",true);return;}
    setCourses(next);setAssignIds(null);setSelected([]);notify(`Đã phân công ${person.name} cho ${ids.length} lớp học phần.`);addActivity(`Đã phân công ${person.name} cho ${targets.map(c=>c.classCode).join(", ")}`);
  }
  function approve(ids:number[]){
    if(courses.some(c=>ids.includes(c.id)&&(!c.lecturerId||hasCollision(c,courses)||c.status==="Xung đột"))){notify("Chưa thể duyệt: có lớp chưa được gán giảng viên hoặc đang xung đột.",true);return;}
    setCourses(prev=>prev.map(c=>ids.includes(c.id)?{...c,status:"Đã duyệt"}:c));setSelected([]);notify(`Đã duyệt ${ids.length} lớp học phần.`);addActivity(`Cô Lan đã duyệt ${ids.length} lớp học phần`);
  }
  function exportData(){
    const rows=[["Học phần","Mã học phần","Lớp","Tín chỉ","Giảng viên","Ngày","Tiết","Phòng","Trạng thái"],...courses.map(c=>[c.name,c.code,c.classCode,String(c.credits),getLecturer(c.lecturerId)?.name??"Chưa phân công",days[c.day],`${c.period}–${c.period+c.duration-1}`,c.room,c.status])];
    const csv="\uFEFF"+rows.map(row=>row.map(cell=>'"'+cell.replace(/"/g,'""')+'"').join(",")).join("\r\n");
    const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8;"}));const link=document.createElement("a");link.href=url;link.download="HUCE-Thoi-khoa-bieu-HK1-2026-2027.csv";link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);notify("Đã xuất dữ liệu học kỳ dưới dạng CSV.");
  }
  function refresh(){setLoading(true);loadingTimer.current=setTimeout(()=>{setLoading(false);notify("Dữ liệu học kỳ đã được cập nhật.");},900);}
  function showWarnings(){setAssignmentStatus("Xung đột");navigate("assignments");}
  const heading=titles[screen];
  const filteredCommands=navigation.filter(n=>normalize(n.title).includes(normalize(commandSearch)));
  const filteredCourses=commandSearch?courses.filter(c=>normalize(`${c.name} ${c.code} ${c.classCode}`).includes(normalize(commandSearch))).slice(0,5):[];
  const navContent=<><a className="brand-link" href="#dashboard" aria-label="HUCE Timetable — Tổng quan" onClick={e=>{e.preventDefault();navigate("dashboard");}}><Brand compact={collapsed&&!mobileMenu} /></a><div className="sidebar-caption">KHÔNG GIAN LÀM VIỆC</div><nav className="main-nav" aria-label="Điều hướng chính">{navigation.map(item=><button key={item.id} aria-label={item.title} title={collapsed?item.title:undefined} className={screen===item.id?"nav-active":""} aria-current={screen===item.id?"page":undefined} onClick={()=>navigate(item.id)}><item.icon size={19} /><span>{item.title}</span>{item.id==="assignments"&&<span className="nav-count">{courses.filter(c=>c.status==="Chờ").length}</span>}{item.id===screen&&<i className="nav-active-dot" />}</button>)}</nav><div className="sidebar-bottom"><div className="semester-card"><span className="semester-card-icon"><GraduationCap size={22} /><Sparkles size={13} /></span><span className="eyebrow">MỖI GIỜ DẠY, MỘT GIÁ TRỊ</span><strong>Học kỳ của những<br />khởi đầu mới.</strong><div><span>Tuần 10 / 16</span><span>62,5%</span></div><div className="track"><span style={{width:"62.5%"}} /></div></div><button className="sidebar-help" onClick={()=>setHelp(true)}><CircleHelp size={18} /><span>Hướng dẫn sử dụng</span><ArrowRight size={15} /></button><div className="sidebar-university"><span className="university-monogram">H</span><span>TRƯỜNG ĐẠI HỌC<br /><strong>XÂY DỰNG HÀ NỘI</strong></span></div></div><button className="collapse-button" aria-label={collapsed?"Mở rộng sidebar":"Thu gọn sidebar"} onClick={()=>setCollapsed(!collapsed)}><PanelLeftClose size={17} /><span>Thu gọn</span><kbd>⌘ B</kbd></button></>;

  return <div className={`huce-prototype ${dark?"theme-dark":""} ${collapsed?"sidebar-collapsed":""}`}>
    <a className="skip-link" href="#main-content">Đến nội dung chính</a>
    <aside className="sidebar">{navContent}</aside>
    {mobileMenu&&<Overlay title="Không gian làm việc" drawer onClose={()=>setMobileMenu(false)} className="mobile-navigation"><div className="mobile-nav-content">{navContent}</div></Overlay>}
    <div className="app-workspace"><header className="topbar"><button className="icon-button mobile-menu-toggle" aria-label="Mở menu" onClick={()=>setMobileMenu(true)}><Menu size={21} /></button><div className="breadcrumb"><span>Không gian làm việc</span><ChevronRight size={13} /><strong>{navigation.find(n=>n.id===screen)?.title}</strong></div><button className="global-search" aria-label="Tìm kiếm toàn cục" onClick={()=>{setCommandSearch("");setCommand(true);}}><Search size={16} /><span>Tìm nhanh mọi thứ…</span><kbd>⌘ K</kbd></button><div className="header-actions"><label className="semester-select"><CalendarDays size={15} /><select aria-label="Chọn học kỳ" value={semester} onChange={e=>setSemester(e.target.value)}><option>HK1 2026–2027</option><option>HK2 2026–2027</option></select><ChevronDown size={13} /></label><span className="header-divider" /><button className="icon-button theme-toggle" aria-label={dark?"Chuyển sang chế độ sáng":"Chuyển sang chế độ tối"} onClick={toggleTheme}>{dark?<Sun size={19} />:<Moon size={19} />}</button><button className="icon-button notification-toggle" aria-label={unread?"Thông báo, có thông báo mới":"Thông báo"} onClick={()=>{setNoticeOpen(true);setUnread(false);}}><Bell size={19} />{unread&&<i />}</button><button className="user-profile" aria-label="Hồ sơ Nguyễn Thị Lan" onClick={()=>setProfile(true)}><span className="user-avatar">L<span /></span><span className="user-info"><strong>Nguyễn Thị Lan</strong><small>{role}</small></span><ChevronDown size={13} /></button></div></header>
    <main ref={mainRef} id="main-content" className="main-content" tabIndex={-1}><div className="page-heading"><div><span className="eyebrow">{heading.eyebrow}<span className="eyebrow-line" /></span><h1>{heading.title}{screen==="dashboard"&&<span className="greeting-star">✦</span>}</h1><p>{heading.subtitle}</p></div><div className="page-actions"><button className="icon-button refresh-button" aria-label="Tải lại dữ liệu" onClick={refresh}><RefreshCw size={16} /></button>{screen==="dashboard"?<span className="date-pill"><CalendarDays size={15} />Thứ Bảy, 07 tháng 11</span>:null}<button className="button primary" disabled={semester!=="HK1 2026–2027"} onClick={screen==="timetable"?exportData:()=>setPicker(true)}>{screen==="timetable"?<ArrowDownToLine size={16} />:<Plus size={17} />}<span>{screen==="timetable"?"Xuất lịch":"Phân công mới"}</span></button></div></div>
    {loading?<LoadingSkeleton />:semester!=="HK1 2026–2027"?<section className="glass semester-empty"><EmptyState title="Học kỳ mới đang chờ bạn" description="Chưa có dữ liệu phân công cho HK2 2026–2027." /><button className="button primary" onClick={()=>setSemester("HK1 2026–2027")}>Về HK1 2026–2027<ArrowRight size={16} /></button></section>:screen==="dashboard"?<DashboardView courses={courses} navigate={navigate} onCourse={c=>setCourseId(c.id)} onWarnings={showWarnings} recent={recent} />:screen==="timetable"?<TimetableView courses={courses} onCourse={c=>setCourseId(c.id)} onMove={moveCourse} week={week} setWeek={setWeek} faculty={faculty} setFaculty={setFaculty} />:screen==="assignments"?<AssignmentsView courses={courses} selected={selected} setSelected={setSelected} onAssign={openAssign} onCourse={c=>setCourseId(c.id)} status={assignmentStatus} setStatus={setAssignmentStatus} onApprove={approve} onExport={exportData} />:<LecturersView courses={courses} onCourse={c=>setCourseId(c.id)} />}
    </main><nav className="mobile-bottom-nav" aria-label="Điều hướng di động">{navigation.map(n=><button key={n.id} className={screen===n.id?"active":""} aria-current={screen===n.id?"page":undefined} onClick={()=>navigate(n.id)}><n.icon size={21} /><span>{n.id==="assignments"?"Phân công":n.title}</span></button>)}</nav></div>
    {currentCourse&&<CourseDetail key={currentCourse.id} course={currentCourse} courses={courses} onClose={()=>setCourseId(null)} onAssign={openAssign} onMove={moveCourse} />}
    {assignIds&&<AssignDialog ids={assignIds} courses={courses} onClose={()=>setAssignIds(null)} onConfirm={confirmAssignment} />}
    {picker&&<Overlay title="Chọn lớp cần phân công" onClose={()=>setPicker(false)}><p className="dialog-description">Chọn một lớp học phần để tìm giảng viên phù hợp.</p><div className="course-picker">{[...courses].sort((a,b)=>Number(a.lecturerId!==null)-Number(b.lecturerId!==null)).map(c=><button key={c.id} onClick={()=>openAssign([c.id])}><span className="picker-icon"><BookOpen size={18} /></span><div><strong>{c.name}</strong><span>{c.code} · {c.classCode}</span></div><StatusChip status={c.status} /><ChevronRight size={15} /></button>)}</div></Overlay>}
    {command&&<Overlay title="Tìm kiếm nhanh" onClose={()=>setCommand(false)} className="command-dialog"><label className="command-input"><Search size={21} /><input data-autofocus placeholder="Tìm trang, học phần hoặc mã lớp…" aria-label="Tìm kiếm toàn cục" value={commandSearch} onChange={e=>setCommandSearch(e.target.value)} /></label><div className="command-results"><span className="eyebrow">ĐI ĐẾN KHÔNG GIAN</span>{filteredCommands.map(n=><button key={n.id} onClick={()=>{setCommand(false);navigate(n.id);}}><n.icon size={18} />{n.title}<ArrowRight size={15} /></button>)}{filteredCourses.length>0&&<span className="eyebrow">LỚP HỌC PHẦN</span>}{filteredCourses.map(c=><button key={c.id} onClick={()=>{setCommand(false);setCourseId(c.id);}}><BookOpen size={18} /><span>{c.name}<small>{c.code} · {c.classCode}</small></span><ArrowRight size={15} /></button>)}{!filteredCommands.length&&!filteredCourses.length&&<EmptyState description="Thử tìm theo tên môn học, mã lớp hoặc tên trang." />}</div><div className="command-footer"><Command size={13} /><span>K để mở nhanh</span><span>Tab để di chuyển · Enter để chọn · Esc để đóng</span></div></Overlay>}
    {noticeOpen&&<Overlay title="Thông báo" drawer onClose={()=>setNoticeOpen(false)}><span className="notification-caption">HỌC KỲ I · 2026–2027</span><button className="notification-card" onClick={()=>{setNoticeOpen(false);showWarnings();}}><span className="warning-symbol danger"><TriangleAlert size={19} /></span><div><strong>Có xung đột cần xử lý</strong><p>Nguyễn Văn Minh đang có 2 lớp trùng giờ vào Thứ 2.</p><small>10 phút trước</small></div><ChevronRight size={17} /></button><button className="notification-card" onClick={()=>{setNoticeOpen(false);navigate("timetable");}}><span className="warning-symbol success"><Check size={19} /></span><div><strong>Lịch tuần 10 đã được cập nhật</strong><p>Xem lịch mới nhất và kiểm tra các lớp học phần của bạn.</p><small>45 phút trước</small></div><ChevronRight size={17} /></button><p className="notification-end"><Check size={14} />Bạn đã xem tất cả thông báo.</p></Overlay>}
    {help&&<Overlay title="Một không gian, mọi kết nối" onClose={()=>setHelp(false)}><div className="help-hero"><GraduationCap size={34} /><h3>Sẵn sàng điều phối học kỳ?</h3><p>Khám phá những công cụ giúp công việc nhẹ nhàng hơn.</p></div><div className="help-items"><div><CalendarDays size={20} /><p><strong>Xếp lịch trực quan</strong>Kéo thả lớp trên lưới tuần. Bấm vào lớp để đổi ngày, tiết hoặc phòng. Dùng Alt + phím mũi tên khi thao tác bàn phím.</p></div><div><Users size={20} /><p><strong>Phân công phù hợp</strong>Chọn lớp, so sánh điểm khớp và quỹ giờ của giảng viên trước khi xác nhận.</p></div><div><ShieldCheck size={20} /><p><strong>Kiểm tra ràng buộc</strong>Vị trí trùng giảng viên hoặc phòng sẽ có cảnh báo. Hãy chọn khung giờ hợp lệ để lưu.</p></div><div><Search size={20} /><p><strong>Tìm mọi thứ nhanh hơn</strong>Nhấn ⌘K hoặc Ctrl+K. Dùng Tab và Enter để mở trang hay chi tiết học phần.</p></div></div><button className="button primary full-width" onClick={()=>{setHelp(false);navigate("timetable");}}>Khám phá thời khóa biểu<ArrowRight size={16} /></button></Overlay>}
    {profile&&<Overlay title="Không gian cá nhân" onClose={()=>setProfile(false)}><div className="profile-header"><span className="user-avatar large-avatar">L</span><h3>Nguyễn Thị Lan</h3><p>lannt@huce.edu.vn</p></div><label className="role-field"><Settings2 size={17} />Vai trò đang xem<select aria-label="Vai trò người dùng" value={role} onChange={e=>setRole(e.target.value)}><option>Phòng Đào tạo</option><option>Trưởng bộ môn</option><option>Giảng viên</option></select></label><div className="inline-notice"><Sparkles size={16} /><span>Prototype sử dụng dữ liệu mẫu. Các thay đổi được giữ trong phiên xem hiện tại.</span></div><button className="button primary full-width" onClick={()=>setProfile(false)}>Quay lại không gian làm việc<ArrowRight size={15} /></button></Overlay>}
    {toast&&<div className={`toast ${toast.error?"toast-error":""}`} role={toast.error?"alert":"status"}><span>{toast.error?<TriangleAlert size={19} />:<Check size={19} />}</span><p>{toast.text}</p><button className="icon-button" aria-label="Đóng thông báo" onClick={()=>setToast(null)}><X size={16} /></button></div>}
  </div>;
}
