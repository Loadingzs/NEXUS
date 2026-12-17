export interface Project {
  id: string;
  name: string;
  description: string;
  createdAt: string;
  updatedAt: string;
}

type Result<T> = { ok: true; value: T } | { ok: false; error: { code: string; message: string } };

export interface ProjectNote {
  id: string;
  projectId: string;
  title: string;
  content: string;
  createdAt: string;
}

export interface MemorySnapshot { projects: Project[]; notes: ProjectNote[] }

export interface DesktopAPI {
  getMemory(): Promise<Result<MemorySnapshot>>;
  getInfo(): Promise<{ version: string; platform: string }>;
  listProjects(): Promise<Result<Project[]>>;
  createProject(input: { name: string; description?: string }): Promise<Result<Project>>;
  updateProject(id: string, input: { name: string; description?: string }): Promise<Result<Project>>;
  listNotes(projectId: string): Promise<Result<ProjectNote[]>>;
  createNote(projectId: string, input: { title: string; content: string }): Promise<Result<ProjectNote>>;
  updateNote(projectId: string, id: string, input: { title: string; content: string }): Promise<Result<ProjectNote>>;
}

declare global { interface Window { nexus?: DesktopAPI } }
