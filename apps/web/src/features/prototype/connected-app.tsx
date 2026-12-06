"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Bell, BookOpen, CalendarDays, Check, ChevronDown, CircleHelp, ClipboardList, GraduationCap, LayoutDashboard, Menu, Moon, PanelLeftClose, Plus, RefreshCw, Search, Sun, TriangleAlert, Users, X } from "lucide-react";
import { api } from "@/src/services/api";
import type { Semester } from "@/src/types/api";
import { ScenarioDialog } from "@/src/features/dashboard/resolution-tools";
import { type Course, type Screen, normalize } from "./data";
import { DashboardView } from "./dashboard-view";
import { TimetableView } from "./timetable-view";
import { AssignmentsView } from "./assignments-view";
import { LecturersView } from "./lecturers-view";
import { CourseDetail } from "./course-dialogs";
import { ConnectedAssignDialog, ConfirmMoveDialog, ExportDialog } from "./connected-dialogs";
import { WorkflowView, type Perform } from "./workflow-view";
import { toWorkspaceModel } from "./workspace-model";
import { workspaceApi, type WorkspaceSnapshot } from "./workspace-api";
import { WorkspaceProvider, livePeriodTimes, type WorkspaceDisplay } from "./workspace-context";
import { EmptyState, LoadingSkeleton, Overlay, StatusChip } from "./ui";
import "./prototype.css";
import "./connected.css";

type Page = Screen | "workflow";
const navigation=[{id:"dashboard" as const,title:"Tổng quan",icon:LayoutDashboard},{id:"timetable" as const,title:"Thời khóa biểu",icon:CalendarDays},{id:"assignments" as const,title:"Phân công giảng dạy",icon:BookOpen},{id:"lecturers" as const,title:"Giảng viên",icon:Users},{id:"workflow" as const,title:"Quy trình học kỳ",icon:ClipboardList}];
const subtitles:Record<Page,string>={dashboard:"Theo dõi học kỳ từ dữ liệu đã lưu, kết nối từng giờ giảng.",timetable:"Lịch tuần, chi tiết từng buổi và điều chỉnh có kiểm tra ràng buộc.",assignments:"Phân công đúng chuyên môn, duyệt và khóa những lựa chọn đã thống nhất.",lecturers:"Hồ sơ, môn giảng dạy và tải tham gia trong học kỳ.",workflow:"Từ nguồn dữ liệu chính thức đến kết quả Excel sẵn sàng sử dụng."};

export function ConnectedTimetableApp(){
  const [workflowStart,setWorkflowStart]=useState(0);
  const [page,setPage]=useState<Page>("dashboard");
  const [semesters,setSemesters]=useState<Semester[]>([]);
  const [sid,setSid]=useState<number|null>(null);
  const sidRef=useRef<number|null>(null);
  const [snapshot,setSnapshot]=useState<WorkspaceSnapshot|null>(null);
  const [loading,setLoading]=useState(true);
  const [loadError,setLoadError]=useState("");
  const [busy,setBusy]=useState(false);
  const busyRef=useRef(false);
  const [dark,setDark]=useState(false);
  const [collapsed,setCollapsed]=useState(false);
  const [mobileMenu,setMobileMenu]=useState(false);
  const [week,setWeek]=useState(1);
  const [faculty,setFaculty]=useState("all");
  const [status,setStatus]=useState("all");
  const [selected,setSelected]=useState<number[]>([]);
  const [detail,setDetail]=useState<Course|null>(null);
  const [assignIds,setAssignIds]=useState<number[]|null>(null);
  const [picker,setPicker]=useState(false);
  const [exporting,setExporting]=useState(false);
  const [proposal,setProposal]=useState<{course:Course;day:number;period:number}|null>(null);
  const [scenario,setScenario]=useState<number|null>(null);
  const [command,setCommand]=useState(false);
  const [query,setQuery]=useState("");
  const [notices,setNotices]=useState(false);
  const [help,setHelp]=useState(false);
  const [toast,setToast]=useState<{text:string;error:boolean}|null>(null);
  const timer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const generation=useRef(0);
  const main=useRef<HTMLElement>(null);
  const semester=semesters.find(s=>s.id===sid)??null;
  const model=useMemo(()=>snapshot&&semester?toWorkspaceModel(snapshot,semester):null,[snapshot,semester]);
  const emptyDisplay:WorkspaceDisplay=useMemo(()=>({live:true,lecturers:[],faculties:[],facultyColor:{},getLecturer:()=>undefined,lecturerLoad:p=>p.hours,periodTimes:livePeriodTimes,semesterName:semester?.name??"Chưa chọn học kỳ",startDate:semester?.start_date??"2026-08-31",weekCount:20,currentWeek:1}),[semester]);
  const courses=model?.courses??[];
  const display=model?.display??emptyDisplay;
  const notify=useCallback((text:string,error=false)=>{if(timer.current)clearTimeout(timer.current);setToast({text,error});timer.current=setTimeout(()=>setToast(null),6500);},[]);

  const loadSnapshot=useCallback(async(id:number)=>{
    const requestGeneration=++generation.current;
    const data=await workspaceApi.snapshot(id);
    if(generation.current===requestGeneration&&sidRef.current===id){setSnapshot(data);setLoadError("");}
    return data;
  },[]);
  const chooseSemester=useCallback(async(id:number)=>{
    sidRef.current=id;setSid(id);setSnapshot(null);setLoading(true);setSelected([]);setDetail(null);setAssignIds(null);setFaculty("all");
    try{localStorage.setItem("huce-workspace-semester-v1",String(id));}catch{/* Optional preference only. */}
    try{await loadSnapshot(id);}catch(e){setLoadError(e instanceof Error?e.message:"Không tải được học kỳ.");}finally{setLoading(false);}
  },[loadSnapshot]);
  const initialize=useCallback(async(preferred?:number)=>{
    setLoading(true);setLoadError("");
    try{
      const items=await api.semesters();setSemesters(items);
      let stored=0;try{stored=Number(localStorage.getItem("huce-workspace-semester-v1"));}catch{/* Optional preference only. */}
      const next=items.find(s=>s.id===(preferred??sidRef.current??stored))??items.find(s=>s.is_active)??items[0];
      if(next)await chooseSemester(next.id);else{setSnapshot(null);sidRef.current=null;setSid(null);setPage("workflow");}
    }catch(e){setLoadError(e instanceof Error?e.message:"Không kết nối được máy chủ HUCE.");}finally{setLoading(false);}
  },[chooseSemester]);
  useEffect(()=>{
    try{setDark(localStorage.getItem("huce-prototype-theme-v1")==="dark");}catch{/* Theme is optional. */}
    const readHash=()=>{const value=window.location.hash.slice(1);if(navigation.some(n=>n.id===value))setPage(value as Page);};readHash();window.addEventListener("hashchange",readHash);
    void initialize();
    return()=>{window.removeEventListener("hashchange",readHash);if(timer.current)clearTimeout(timer.current);};
  },[initialize]);
  const modelWeek=model?.display.currentWeek;
  useEffect(()=>{if(modelWeek)setWeek(modelWeek);},[sid,modelWeek]);
  useEffect(()=>{const handler=(e:KeyboardEvent)=>{if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==="k"){e.preventDefault();if(!document.querySelector(".overlay")){setQuery("");setCommand(true);}}if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==="b"){e.preventDefault();setCollapsed(v=>!v);}};window.addEventListener("keydown",handler);return()=>window.removeEventListener("keydown",handler);},[]);
  const perform:Perform=useCallback(async(operation,success)=>{
    if(busyRef.current)return false;
    busyRef.current=true;setBusy(true);let committed=false;
    try{await operation();committed=true;if(sidRef.current)await loadSnapshot(sidRef.current);notify(success);return true;}
    catch(e){const message=e instanceof Error?e.message:"Không hoàn tất được thao tác.";if(committed)setLoadError(message);notify(committed?`Thao tác đã hoàn tất nhưng chưa tải lại được dữ liệu: ${message}`:message,true);return committed;}
    finally{busyRef.current=false;setBusy(false);}
  },[loadSnapshot,notify]);
  function navigate(next:Page){setPage(next);window.location.hash=next;setMobileMenu(false);setSelected([]);main.current?.focus();window.scrollTo({top:0,behavior:"instant"});}
  function toggleTheme(){setDark(v=>{try{localStorage.setItem("huce-prototype-theme-v1",v?"light":"dark");}catch{/* Theme is optional. */}return !v;});}
  function openAssign(ids:number[]){setDetail(null);setPicker(false);setAssignIds(ids);}
  function proposeMove(course:Course,day:number,period:number){if(busyRef.current)return;setDetail(null);setProposal({course,day,period});}
  async function saveMove(actor:string,reason:string){
    if(!sid||!snapshot||!proposal)return;
    const original=snapshot.classes.find(c=>c.id===proposal.course.id)?.sessions[proposal.course.meetingIndex??0];
    if(!original){notify("Không tìm thấy buổi học hiện tại. Hãy tải lại dữ liệu.",true);return;}
    if(await perform(()=>workspaceApi.move(sid,snapshot,proposal.course.id,{meeting_index:proposal.course.meetingIndex??0,weekday:proposal.day+2,start_period:proposal.period,room:proposal.course.room,actor,reason,expected_meeting:{weekday:original.weekday,start_period:original.start_period,end_period:original.end_period,room:original.room}}),"Đã lưu điều chỉnh lịch và ghi lịch sử học kỳ."))setProposal(null);
  }
  function approve(ids:number[]){if(sid&&snapshot)void perform(()=>workspaceApi.bulk(sid,snapshot,ids,null,true),"Đã duyệt và khóa các lớp được chọn.").then(ok=>{if(ok)setSelected([]);});}
  function warnings(){setStatus("Xung đột");navigate("assignments");}
  const commands=navigation.filter(n=>normalize(n.title).includes(normalize(query)));
  const searchCourses=query?courses.filter(c=>normalize(`${c.name} ${c.code} ${c.classCode}`).includes(normalize(query))).slice(0,8):[];
  const revisionLabel=snapshot?`Phiên bản nguồn ${snapshot.revision}${snapshot.run_id?` · Phương án #${snapshot.run_id}`:""}`:"Chưa có nguồn dữ liệu";
  const nav=<><a className="brand-link" href="#dashboard" onClick={e=>{e.preventDefault();navigate("dashboard");}}><div className="brand"><span className="brand-symbol"><GraduationCap size={25}/></span>{!collapsed||mobileMenu?<span className="brand-type"><strong>HUCE<span>Timetable</span></strong><small>KẾT NỐI · ĐỒNG BỘ · KIẾN TẠO</small></span>:null}</div></a><div className="sidebar-caption">KHÔNG GIAN LÀM VIỆC</div><nav className="main-nav" aria-label="Điều hướng chính">{navigation.map(n=><button key={n.id} aria-label={n.title} aria-current={page===n.id?"page":undefined} className={page===n.id?"nav-active":""} onClick={()=>navigate(n.id)}><n.icon size={19}/><span>{n.title}</span>{page===n.id&&<i className="nav-active-dot"/>}</button>)}</nav><div className="sidebar-bottom"><div className="semester-card"><GraduationCap size={25}/><span className="eyebrow">DỮ LIỆU ĐƯỢC LƯU TẠI MÁY CHỦ</span><strong>{semester?.name??"Một học kỳ mới đang chờ bạn."}</strong><p>{revisionLabel}</p><div className="track"><span className="fill-blue" style={{width:`${courses.length?courses.filter(c=>c.lecturerId!==null).length/courses.length*100:0}%`}}/></div></div><button className="sidebar-help" onClick={()=>setHelp(true)}><CircleHelp size={18}/><span>Hướng dẫn quy trình</span><ArrowRight size={14}/></button><div className="sidebar-university"><span className="university-monogram">H</span><span>TRƯỜNG ĐẠI HỌC<br/><strong>XÂY DỰNG HÀ NỘI</strong></span></div></div><button className="collapse-button" aria-label={collapsed?"Mở rộng sidebar":"Thu gọn sidebar"} onClick={()=>setCollapsed(v=>!v)}><PanelLeftClose size={17}/><span>Thu gọn</span><kbd>⌘ B</kbd></button></>;
  return <WorkspaceProvider value={display}><div className={`huce-prototype live-workspace ${dark?"theme-dark":""} ${collapsed?"sidebar-collapsed":""}`}><a className="skip-link" href="#main-content">Đến nội dung chính</a><aside className="sidebar">{nav}</aside>{mobileMenu&&<Overlay title="Không gian làm việc" drawer className="mobile-navigation" onClose={()=>setMobileMenu(false)}><div className="mobile-nav-content">{nav}</div></Overlay>}
    <div className="app-workspace"><header className="topbar"><button className="icon-button mobile-menu-toggle" aria-label="Mở menu" onClick={()=>setMobileMenu(true)}><Menu size={21}/></button><div className="breadcrumb"><span>Không gian điều phối</span><strong>{navigation.find(n=>n.id===page)?.title}</strong></div><button className="global-search" aria-label="Tìm kiếm toàn cục" onClick={()=>{setQuery("");setCommand(true);}}><Search size={17}/><span>Tìm nhanh mọi thứ…</span><kbd>⌘ K</kbd></button><div className="header-actions"><label className="semester-select"><CalendarDays size={15}/><select aria-label="Chọn học kỳ" disabled={busy||loading} value={sid??""} onChange={e=>void chooseSemester(Number(e.target.value))}>{!semesters.length&&<option value="">Chưa có học kỳ</option>}{semesters.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select><ChevronDown size={13}/></label><span className="header-divider"/><button className="icon-button theme-toggle" aria-label={dark?"Chuyển sang chế độ sáng":"Chuyển sang chế độ tối"} onClick={toggleTheme}>{dark?<Sun size={19}/>:<Moon size={19}/>}</button><button className="icon-button notification-toggle" aria-label="Thông báo và lịch sử" onClick={()=>setNotices(true)}><Bell size={19}/></button><button className="user-profile" onClick={()=>setHelp(true)}><span className="user-avatar">{semester?.head_name?.slice(0,1)??"H"}</span><span className="user-info"><strong>{semester?.head_name??"Điều phối học kỳ"}</strong><small>{semester?.department_name??"HUCE Timetable"}</small></span></button></div></header>
    <main className="main-content" id="main-content" ref={main} tabIndex={-1}><div className="page-heading"><div><span className="eyebrow">KHÔNG GIAN ĐIỀU PHỐI GIẢNG DẠY</span><h1>{navigation.find(n=>n.id===page)?.title}</h1><p>{subtitles[page]}</p></div><div className="page-actions"><button className="icon-button refresh-button" aria-label="Tải lại dữ liệu" disabled={busy||loading} onClick={()=>void initialize()}><RefreshCw size={17}/></button><button className="button secondary" onClick={()=>navigate("workflow")}><ClipboardList size={15}/><span>Quy trình học kỳ</span></button><button className="button primary" disabled={busy||!!loadError||!snapshot} onClick={()=>page==="timetable"?setExporting(true):setPicker(true)}><Plus size={16}/><span>{page==="timetable"?"Xuất lịch":"Phân công mới"}</span></button></div></div>
    {busy&&<div className="operation-banner" role="status"><RefreshCw size={15}/>Đang xử lý và đồng bộ dữ liệu. Vui lòng chờ…</div>}{loadError&&<div className="inline-notice danger" role="alert"><TriangleAlert size={18}/><span>{loadError}</span><button className="button secondary" disabled={busy} onClick={()=>void initialize()}>Thử kết nối lại</button></div>}
    {loading?<LoadingSkeleton/>:page==="workflow"?<WorkflowView initialStep={workflowStart} semester={semester} snapshot={snapshot} perform={perform} busy={busy} onCreated={async id=>{setWorkflowStart(1);await initialize(id);}} onAssignments={()=>navigate("assignments")} onExport={()=>setExporting(true)} onScenario={setScenario}/>:!snapshot||!semester?<section className="glass semester-empty"><EmptyState title={loadError?"Chưa kết nối được dữ liệu":"Bắt đầu học kỳ đầu tiên"} description={loadError?"Kiểm tra máy chủ local rồi thử tải lại. Dữ liệu mẫu không thay thế dữ liệu bị lỗi.":"Tạo học kỳ và đối chiếu nguồn Excel trước khi phân công."}/><button className="button primary" onClick={()=>navigate("workflow")}>Mở quy trình học kỳ<ArrowRight size={16}/></button></section>:page==="dashboard"?<DashboardView courses={courses} navigate={navigate} onCourse={setDetail} onWarnings={warnings} recent={snapshot.activity.map(a=>a.message)}/>:page==="timetable"?<TimetableView courses={courses} onCourse={setDetail} onMove={proposeMove} week={week} setWeek={setWeek} faculty={faculty} setFaculty={setFaculty}/>:page==="assignments"?<AssignmentsView courses={courses} selected={selected} setSelected={setSelected} onAssign={openAssign} onCourse={setDetail} status={status} setStatus={setStatus} onApprove={approve} onExport={()=>setExporting(true)}/>:<LecturersView courses={courses} onCourse={setDetail}/>}
    {snapshot&&<p className="live-data-caption"><span className="live-dot"/>{revisionLabel} · Dữ liệu được lưu sau khi server xác nhận.</p>}</main><nav className="mobile-bottom-nav" aria-label="Điều hướng di động">{navigation.map(n=><button key={n.id} aria-label={n.title} aria-current={page===n.id?"page":undefined} className={page===n.id?"active":""} onClick={()=>navigate(n.id)}><n.icon size={20}/><span>{n.id==="assignments"?"Phân công":n.id==="workflow"?"Quy trình":n.title}</span></button>)}</nav></div>
    {detail&&<CourseDetail key={`${detail.id}-${detail.meetingIndex??0}`} course={detail} courses={courses} onClose={()=>setDetail(null)} onAssign={openAssign} onMove={proposeMove} onUnlock={id=>{if(sid)void perform(()=>api.unlock(id,sid),"Đã mở khóa phân công.").then(ok=>{if(ok)setDetail(null);});}}/>}
    {assignIds&&sid&&<ConnectedAssignDialog ids={assignIds} semesterId={sid} busy={busy} onClose={()=>setAssignIds(null)} onConfirm={lecturerId=>{if(snapshot)void perform(()=>workspaceApi.bulk(sid,snapshot,assignIds,lecturerId),"Đã lưu phân công giảng viên.").then(ok=>{if(ok){setAssignIds(null);setSelected([]);}});}}/>}
    {proposal&&<ConfirmMoveDialog proposal={proposal} actorDefault={semester?.head_name??""} onClose={()=>setProposal(null)} onSave={(actor,reason)=>void saveMove(actor,reason)} busy={busy}/>}
    {exporting&&semester&&snapshot&&<ExportDialog semester={semester} snapshot={snapshot} busy={busy} perform={perform} onClose={()=>setExporting(false)}/>}
    {scenario&&sid&&<ScenarioDialog classId={scenario} semesterId={sid} focusLecturerId={null} onClose={()=>setScenario(null)} onMerge={async (ids,preview)=>{await api.mergeClasses(ids,sid,undefined,preview);}} onApplied={message=>{setScenario(null);notify(message);void loadSnapshot(sid).catch(e=>setLoadError(e.message));}}/>}
    {picker&&<Overlay title="Chọn lớp cần phân công" onClose={()=>setPicker(false)}><div className="course-picker">{courses.map(c=><button key={c.id} disabled={busy} onClick={()=>openAssign([c.id])}><div><strong>{c.name}</strong><span>{c.code} · {c.classCode}</span></div><StatusChip status={c.status}/></button>)}{!courses.length&&<EmptyState title="Chưa có lớp học phần" description="Nạp nguồn lịch ở mục Quy trình học kỳ."/>}</div></Overlay>}
    {command&&<Overlay title="Tìm kiếm nhanh" className="command-dialog" onClose={()=>setCommand(false)}><label className="command-input"><Search size={20}/><input data-autofocus aria-label="Từ khóa tìm kiếm toàn cục" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Tên học phần, mã lớp hoặc trang…"/></label><div className="command-results">{commands.map(n=><button key={n.id} onClick={()=>{setCommand(false);navigate(n.id);}}><n.icon size={18}/>{n.title}<ArrowRight size={15}/></button>)}{searchCourses.map(c=><button key={c.id} onClick={()=>{setCommand(false);setDetail(c);}}><BookOpen size={17}/><span>{c.name}<small>{c.code} · {c.classCode}</small></span><ArrowRight size={14}/></button>)}{!commands.length&&!searchCourses.length&&<EmptyState/>}</div></Overlay>}
    {notices&&<Overlay title="Thông báo và lịch sử học kỳ" drawer onClose={()=>setNotices(false)}>{snapshot?.activity.map(a=><div className="notification-card" key={a.id}><Check size={18}/><p>{a.message}</p></div>)}{snapshot?.problems.map((p,i)=><button className="notification-card" key={`${p.code}-${i}`} onClick={()=>{setNotices(false);if(p.entity_type==="class")setScenario(Number(p.entity_id));else navigate("workflow");}}><TriangleAlert size={18}/><div><strong>{p.code}</strong><p>{p.message}</p></div><ArrowRight size={15}/></button>)}{!snapshot?.activity.length&&!snapshot?.problems.length&&<EmptyState title="Chưa có thông báo" description="Các hoạt động và vấn đề của học kỳ sẽ xuất hiện tại đây."/>}</Overlay>}
    {help&&<Overlay title="Quy trình HUCE Timetable" onClose={()=>setHelp(false)}><div className="help-hero"><GraduationCap size={35}/><h3>Một học kỳ, một luồng xuyên suốt.</h3></div><div className="help-items">{["Tạo học kỳ với mốc ngày và đơn vị quản lý.","Tải Excel, đối chiếu và kích hoạt lịch/nguyện vọng chính thức.","Xác nhận danh tính và môn có thể giảng dạy.","Rà soát, xác nhận và áp dụng nguyện vọng.","Kiểm tra ràng buộc, chạy phân công hoặc xử lý từng lớp.","Duyệt/khóa phân công và xuất Excel chi tiết hoặc ma trận."].map((text,i)=><div key={text}><span className="step-number">{i+1}</span><p>{text}</p></div>)}</div><p className="inline-notice">Đây là không gian local. Danh tính người xác nhận được ghi trong lịch sử điều chỉnh; đăng nhập và phân quyền nhiều người dùng chưa được bật.</p><button className="button primary full-width" onClick={()=>{setHelp(false);navigate("workflow");}}>Mở quy trình học kỳ<ArrowRight size={16}/></button></Overlay>}
    {toast&&<div className={`toast ${toast.error?"toast-error":""}`} role={toast.error?"alert":"status"}><span>{toast.error?<TriangleAlert size={19}/>:<Check size={19}/>}</span><p>{toast.text}</p><button className="icon-button" aria-label="Đóng thông báo" onClick={()=>setToast(null)}><X size={16}/></button></div>}
  </div></WorkspaceProvider>;
}
