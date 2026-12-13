export interface Project {
  id: string;
  name: string;
  description: string;
  createdAt: string;
  updatedAt: string;
}

type Result<T> = { ok: true; value: T } | { ok: false; error: { code: string; message: string } };

export interface DesktopAPI {
  getInfo(): Promise<{ version: string; platform: string }>;
  listProjects(): Promise<Result<Project[]>>;
  createProject(input: { name: string; description?: string }): Promise<Result<Project>>;
  updateProject(id: string, input: { name: string; description?: string }): Promise<Result<Project>>;
}

declare global { interface Window { nexus?: DesktopAPI } }
