import { API_URL } from "@/src/services/api";
import type { ClassItem, DashboardMetrics, LecturerReviewResponse, Problem, SourceState, Workload } from "@/src/types/api";

export type WorkspaceSnapshot = {
  revision: number;
  run_id: number | null;
  classes: ClassItem[];
  dashboard: DashboardMetrics;
  workload: Workload[];
  lecturers: LecturerReviewResponse;
  sources: SourceState;
  problems: Problem[];
  activity: Array<{id:number;message:string}>;
};
export async function workspaceRequest<T>(path:string,init?:RequestInit):Promise<T> {
  const response=await fetch(`${API_URL}/api/v1${path}`,{...init,cache:"no-store",signal:init?.signal??AbortSignal.timeout(150000),headers:{"Content-Type":"application/json",...init?.headers}});
  if(!response.ok){
    const payload=await response.json().catch(()=>({detail:"Máy chủ chưa sẵn sàng. Hãy thử tải lại."}));
    const detail=payload.detail;
    throw new Error(typeof detail==="string"?detail:detail?.message??detail?.blocking_reasons?.join(", ")??"Yêu cầu không thành công.");
  }
  return response.json();
}
export const workspaceApi={
  snapshot:(sid:number,signal?:AbortSignal)=>workspaceRequest<WorkspaceSnapshot>(`/workspace?semester_id=${sid}`,{signal}),
  bulk:(sid:number,data:WorkspaceSnapshot,ids:number[],lecturerId:number|null,approve=false)=>workspaceRequest(`/workspace/assignments/bulk?semester_id=${sid}`,{method:"POST",body:JSON.stringify({class_ids:ids,lecturer_id:lecturerId,approve,expected_revision:data.revision,expected_run_id:data.run_id})}),
  move:(sid:number,data:WorkspaceSnapshot,classId:number,payload:Record<string,unknown>)=>workspaceRequest(`/workspace/classes/${classId}/meeting?semester_id=${sid}`,{method:"PATCH",body:JSON.stringify({...payload,expected_revision:data.revision,expected_run_id:data.run_id})}),
};
