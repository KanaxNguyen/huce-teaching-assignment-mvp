import type { Semester } from "@/src/types/api";
import type { Course, Lecturer } from "./data";
import { palette, livePeriodTimes, type WorkspaceDisplay } from "./workspace-context";
import type { WorkspaceSnapshot } from "./workspace-api";

export function toWorkspaceModel(snapshot:WorkspaceSnapshot,semester:Semester) {
  const faculties=[...new Set([semester.department_name,...snapshot.lecturers.items.map(p=>p.department||semester.department_name)])].sort();
  if(!faculties.length)faculties.push(semester.department_name);
  const facultyColor=Object.fromEntries(faculties.map((name,i)=>[name,palette[i%palette.length]]));
  const people:Lecturer[]=snapshot.lecturers.items.map(p=>({
    id:p.id,name:p.name,title:"",faculty:p.department||semester.department_name,
    initials:p.name.split(/\s+/).filter(Boolean).slice(-2).map(s=>s[0]).join(""),
    color:facultyColor[p.department||semester.department_name],
    hours:snapshot.workload.find(w=>w.lecturer_id===p.id)?.credits??0,max:p.quota_max??24,
    subjects:p.capabilities.filter(c=>c.allowed&&c.confirmed).map(c=>c.course_name),email:p.email??"",measured:true,unit:"tín chỉ",
  }));
  const getLecturer=(id:number|null)=>people.find(p=>p.id===id);
  const courses:Course[]=snapshot.classes.map(c=>{
    const first=c.sessions[0];
    const conflicts=snapshot.problems.some(p=>p.severity==="critical"&&(String(p.entity_id)===String(c.id)||(p.lecturer_id!==null&&p.lecturer_id===c.lecturer_id)));
    return {id:c.id,courseId:c.course_id,name:c.course_name,code:c.course_code,classCode:c.class_code,credits:c.credits,students:0,
      faculty:getLecturer(c.lecturer_id)?.faculty??semester.department_name,lecturerId:c.lecturer_id,
      status:conflicts?"Xung đột":c.locked_assignment?"Đã duyệt":"Chờ",locked:c.locked_assignment,
      day:(first?.weekday??2)-2,period:first?.start_period??1,duration:first?(first.end_period-first.start_period+1):1,
      room:first?.room??"",weeks:first?.active_weeks??[],startDate:first?.start_date,endDate:first?.end_date,
      meetings:c.sessions.map(s=>({day:s.weekday-2,period:s.start_period,duration:s.end_period-s.start_period+1,room:s.room,weeks:s.active_weeks,startDate:s.start_date,endDate:s.end_date})),
    };
  });
  const weekCount=Math.max(1,Math.ceil((Date.parse(semester.end_date)-Date.parse(semester.start_date))/604800000));
  const now=new Date(new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Ho_Chi_Minh",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date()));
  const currentWeek=Math.min(weekCount,Math.max(1,Math.floor((now.getTime()-Date.parse(semester.start_date))/604800000)+1));
  const display:WorkspaceDisplay={live:true,lecturers:people,faculties,facultyColor,getLecturer,lecturerLoad:p=>p.hours,periodTimes:livePeriodTimes,semesterName:semester.name,startDate:semester.start_date,weekCount,currentWeek};
  return {courses,people,display};
}
