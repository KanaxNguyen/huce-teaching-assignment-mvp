"use client";

import { createContext, useContext, type ReactNode } from "react";
import { faculties, facultyColor, getLecturer, lecturerLoad, lecturers, periodTimes, type Lecturer } from "./data";

export const palette = ["blue", "purple", "orange", "teal", "pink", "cyan", "indigo", "lime"];
export const livePeriodTimes = [...periodTimes, "18:30", "19:25", "20:20", "Theo lịch lớp"];
export type WorkspaceDisplay = {
  live: boolean;
  lecturers: Lecturer[];
  faculties: string[];
  facultyColor: Record<string, string>;
  getLecturer: typeof getLecturer;
  lecturerLoad: typeof lecturerLoad;
  periodTimes: string[];
  semesterName: string;
  startDate: string;
  weekCount: number;
  currentWeek: number;
};
const defaults: WorkspaceDisplay = {live:false,lecturers,faculties,facultyColor,getLecturer,lecturerLoad,periodTimes,semesterName:"HK1 2026–2027",startDate:"2026-08-31",weekCount:16,currentWeek:10};
const Context = createContext<WorkspaceDisplay>(defaults);
export function WorkspaceProvider({value,children}:{value:WorkspaceDisplay;children:ReactNode}) {
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function useWorkspaceDisplay(){return useContext(Context);}

export function meetingKey(course: {id:number;meetingIndex?:number}) { return `${course.id}:${course.meetingIndex??0}`; }
