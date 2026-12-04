import { inferVideoType } from '../types/videogen';
import type { VideoGenProject } from '../types/videogen';

export interface VideoProjectSession {
  id?: string | number;
  sessionId?: string | number;
  sessionTitle?: string;
  sessionContent?: unknown;
  content?: unknown;
  createTime?: unknown;
  updateTime?: unknown;
}

export type VideoProjectListEntry = VideoGenProject & { summaryOnly?: boolean };

export function projectTimestamp(value: unknown): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value !== 'string' || !value) return 0;
  const cn = value.match(/(\d{4})\/(\d{1,2})\/(\d{1,2})\s+(上午|下午)(\d{1,2}):(\d{2})/);
  if (cn) {
    const [, year, month, day, period, hour, minute] = cn;
    const hours = Number(hour) % 12 + (period === '下午' ? 12 : 0);
    return new Date(Number(year), Number(month) - 1, Number(day), hours, Number(minute)).getTime();
  }
  return Number(value) || Date.parse(value) || 0;
}

export function parseVideoProject(value: unknown): Partial<VideoGenProject> | null {
  try {
    const project = typeof value === 'string' ? JSON.parse(value) : value;
    if (!project || typeof project !== 'object' || Array.isArray(project)) return null;
    if (!Array.isArray(project.shots) && typeof project.rawScript !== 'string' && !project.scriptData) return null;
    return project;
  } catch { return null; }
}

// Select a whole revision. Mixing shots by position loses edits, media and intentional deletions.
export function selectProjectVersion(
  first: Partial<VideoGenProject>, second: Partial<VideoGenProject>,
): Partial<VideoGenProject> {
  const newer = projectTimestamp(second.lastModified) >= projectTimestamp(first.lastModified) ? second : first;
  const older = newer === second ? first : second;
  const defined = Object.fromEntries(Object.entries(newer).filter(([, value]) => value !== undefined));
  return { ...older, ...defined };
}

export function normalizeVideoProject(project: Partial<VideoGenProject> & { id: string }): VideoGenProject {
  const normalized: VideoProjectListEntry = {
    ...project,
    id: project.id,
    title: project.title || '未命名项目',
    createdAt: projectTimestamp(project.createdAt),
    lastModified: projectTimestamp(project.lastModified),
    stage: project.stage || 'script',
    rawScript: project.rawScript ?? '',
    targetDuration: project.targetDuration || '60s',
    language: project.language || '中文',
    scriptData: project.scriptData ?? null,
    shots: Array.isArray(project.shots) ? project.shots : [],
    videoType: project.videoType || inferVideoType(project),
    isParsingScript: false,
    batchProgress: null,
    isBatchStopping: false,
  };
  delete normalized.summaryOnly;
  return normalized;
}

export function mergeVideoProjectSessions(sessions: VideoProjectSession[], localProjects: VideoGenProject[]): VideoProjectListEntry[] {
  const projects = new Map<string, VideoProjectListEntry>(localProjects.map(project => [project.id, project]));
  const localBySession = new Map(localProjects.filter(p => p.sessionId).map(p => [String(p.sessionId), p]));
  for (const session of sessions) {
    const sessionId = String(session.id || session.sessionId || '');
    if (!sessionId) continue;
    const initial = parseVideoProject(session.sessionContent);
    const current = parseVideoProject(session.content);
    const payload = initial && current ? selectProjectVersion(initial, current) : current || initial;
    const remote = payload ? {
      ...payload,
      lastModified: projectTimestamp(payload.lastModified) || projectTimestamp(session.updateTime || session.createTime),
    } : null;
    const local = (remote?.id && projects.get(remote.id)) || localBySession.get(sessionId);
    const id = local?.id || remote?.id || `proj_${sessionId}`;
    // A list row with no content is metadata, never an empty revision of a local project.
    const selected = remote && local ? selectProjectVersion(remote, local) : local || remote || {};
    projects.set(id, { ...normalizeVideoProject({
      ...selected,
      id,
      sessionId,
      title: selected.title || session.sessionTitle,
      createdAt: selected.createdAt || projectTimestamp(session.createTime),
      lastModified: selected.lastModified || (remote ? projectTimestamp(session.updateTime || session.createTime) : 0),
    }), summaryOnly: !local && !remote });
  }
  return [...projects.values()].sort((a, b) => b.lastModified - a.lastModified);
}

export function latestProjectHistory(rows: { content?: unknown; createTime?: unknown }[]): Partial<VideoGenProject> | null {
  let latest: Partial<VideoGenProject> | null = null;
  for (const row of rows) {
    const project = parseVideoProject(row.content);
    if (!project) continue;
    const revision = { ...project, lastModified: projectTimestamp(project.lastModified) || projectTimestamp(row.createTime) };
    latest = latest ? selectProjectVersion(latest, revision) : revision;
  }
  return latest;
}
