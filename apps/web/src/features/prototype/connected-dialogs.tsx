"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, ArrowRight, Check, FileSpreadsheet, ShieldCheck, UserPlus } from "lucide-react";
import { api } from "@/src/services/api";
import type { CandidateAnalysisItem, Semester } from "@/src/types/api";
import type { Course } from "./data";
import { days } from "./data";
import { Avatar, EmptyState, Overlay } from "./ui";
import { useWorkspaceDisplay } from "./workspace-context";
import type { WorkspaceSnapshot } from "./workspace-api";
import type { Perform } from "./workflow-view";

export function ConnectedAssignDialog({ids,semesterId,onClose,onConfirm,busy}:{ids:number[];semesterId:number;onClose:()=>void;onConfirm:(id:number)=>void;busy:boolean}){
  const {lecturers}=useWorkspaceDisplay();
  const [results,setResults]=useState<CandidateAnalysisItem[][]>([]);
  const [selected,setSelected]=useState<number|null>(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  useEffect(()=>{let ignore=false;setLoading(true);Promise.all(ids.map(id=>api.candidateAnalysis(id,semesterId))).then(data=>{if(!ignore)setResults(data);}).catch(e=>{if(!ignore)setError(e instanceof Error?e.message:"Không đọc được điều kiện giảng viên.");}).finally(()=>{if(!ignore)setLoading(false);});return()=>{ignore=true;};},[ids,semesterId]);
  const candidates=lecturers.map(person=>{const rows=results.map(list=>list.find(r=>r.lecturer_id===person.id));return {person,eligible:rows.length===ids.length&&rows.every(r=>r?.is_eligible),reason:rows.find(r=>!r?.is_eligible)?.details??"Chưa có dữ liệu xác thực",credits:rows[0]?.workload.credits??person.hours};}).sort((a,b)=>Number(b.eligible)-Number(a.eligible)||a.credits-b.credits);
  return <Overlay title="Gán giảng viên" onClose={onClose}><div className="assign-dialog-intro"><span className="assign-dialog-icon"><UserPlus size={24}/></span><div><h3>Phân công {ids.length} lớp học phần</h3><p>Đối chiếu chuyên môn, nguyện vọng, lịch và định mức tại server.</p></div></div>{loading?<div className="inline-notice" role="status">Đang kiểm tra giảng viên phù hợp…</div>:error?<div className="inline-notice danger" role="alert">{error}</div>:<div className="candidate-list">{candidates.map(({person,eligible,reason,credits})=><button key={person.id} className={`candidate-card ${selected===person.id?"candidate-selected":""}`} disabled={!eligible||busy} aria-pressed={selected===person.id} onClick={()=>setSelected(person.id)}><Avatar person={person}/><div className="candidate-main"><strong>{person.name}</strong><span>{person.faculty} · {credits}/{person.max} tín chỉ đã phân công</span><small className={eligible?"":"danger-text"}>{eligible?"Đủ điều kiện cho các lớp đã chọn":reason}</small></div><span className={`status-chip ${eligible?"success":"warning"}`}>{eligible?"Phù hợp":"Cần xử lý"}</span></button>)}</div>}{!loading&&!candidates.length&&<EmptyState title="Chưa có hồ sơ giảng viên" description="Thêm giảng viên và xác nhận môn giảng dạy trong Quy trình học kỳ."/>}<div className="assignment-assurance"><ShieldCheck size={17}/>Server kiểm tra lại toàn bộ lựa chọn trước khi lưu.</div><div className="dialog-footer"><button className="button secondary" onClick={onClose} disabled={busy}>Hủy</button><button className="button primary" disabled={!selected||busy||loading} onClick={()=>{if(selected)onConfirm(selected);}}>Xác nhận phân công<ArrowRight size={16}/></button></div></Overlay>;
}

export function ConfirmMoveDialog({proposal,actorDefault,onClose,onSave,busy}:{proposal:{course:Course;day:number;period:number};actorDefault:string;onClose:()=>void;onSave:(actor:string,reason:string)=>void;busy:boolean}){
  const [actor,setActor]=useState(actorDefault);
  const [reason,setReason]=useState("");
  return <Overlay title="Xác nhận điều chỉnh lịch" onClose={onClose}><div className="inline-notice warning"><AlertTriangle size={19}/><span>Điều chỉnh lịch chính thức của lớp {proposal.course.classCode}. Thay đổi được kiểm tra tại server và ghi vào lịch sử học kỳ.</span></div><div className="move-summary"><strong>{proposal.course.name}</strong><p>{days[proposal.course.day]} · Tiết {proposal.course.period}–{proposal.course.period+proposal.course.duration-1}</p><ArrowRight size={18}/><p>{days[proposal.day]} · Tiết {proposal.period}–{proposal.period+proposal.course.duration-1} · {proposal.course.room}</p></div><label className="stacked-field">Người xác nhận<input value={actor} onChange={e=>setActor(e.target.value)} minLength={2} disabled={busy}/></label><label className="stacked-field">Lý do điều chỉnh<textarea data-autofocus value={reason} onChange={e=>setReason(e.target.value)} minLength={5} placeholder="Lý do thay đổi lịch đã được thống nhất" disabled={busy}/></label><div className="dialog-footer"><button className="button secondary" onClick={onClose} disabled={busy}>Hủy</button><button className="button primary" disabled={busy||actor.trim().length<2||reason.trim().length<5} onClick={()=>onSave(actor.trim(),reason.trim())}>Kiểm tra và lưu thay đổi<Check size={16}/></button></div></Overlay>;
}

export function ExportDialog({semester,snapshot,perform,onClose,busy}:{semester:Semester;snapshot:WorkspaceSnapshot;perform:Perform;onClose:()=>void;busy:boolean}){
  const [mode,setMode]=useState<"draft"|"final">("draft");
  const [format,setFormat]=useState<"detailed"|"matrix">("detailed");
  return <Overlay title="Xuất kết quả phân công" onClose={onClose}><div className="export-readiness"><FileSpreadsheet size={34}/><h3>{semester.name}</h3><p>{snapshot.dashboard.classes} lớp · {snapshot.dashboard.unassigned_classes} lớp chưa phân công</p></div><label className="stacked-field">Nội dung xuất<select value={format} onChange={e=>setFormat(e.target.value as "detailed"|"matrix")}><option value="detailed">Bảng phân công chi tiết (.xlsx)</option><option value="matrix">Ma trận giảng viên × ngày (.xlsx)</option></select></label><label className="stacked-field">Loại kết quả<select value={mode} onChange={e=>setMode(e.target.value as "draft"|"final")}><option value="draft">Bản nháp — phục vụ đối chiếu</option><option value="final">Bản chính thức — kiểm tra điều kiện đầy đủ</option></select></label>{mode==="final"&&<div className="inline-notice warning">Server sẽ từ chối xuất nếu nguồn chưa được xác nhận, còn xung đột hoặc chưa phân công hết lớp.</div>}<div className="dialog-footer"><button className="button secondary" onClick={onClose} disabled={busy}>Đóng</button><button className="button primary" disabled={busy||!snapshot.run_id} onClick={()=>void perform(()=>api.download(api.exportPostUrl(semester.id),"HUCE-Phan-cong.xlsx",{mode,export_type:format}),"Đã tải kết quả Excel.").then(ok=>{if(ok)onClose();})}>Tải Excel<FileSpreadsheet size={16}/></button></div></Overlay>;
}
