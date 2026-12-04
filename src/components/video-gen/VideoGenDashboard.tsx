import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Trash2, Loader2, Folder, ChevronRight, Calendar, AlertTriangle, Upload, ArrowLeft } from 'lucide-react';
import type { VideoGenProject } from '../../types/videogen';
import { mergeVideoProjectSessions } from '../../services/videoProjectSync';
import type { VideoProjectListEntry } from '../../services/videoProjectSync';
import { createNewProjectState, saveProjectToDB, cacheProjectToDB, getAllProjectsMetadata } from '../../services/videogenService';
import { chatApi } from '../../services/chatApi';

interface Props {
  onOpenProject: (project: VideoGenProject, contentAvailable?: boolean) => void;
}

const VideoGenDashboard: React.FC<Props> = ({ onOpenProject }) => {
  const navigate = useNavigate();
  const [projects, setProjects] = useState<VideoProjectListEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false); // 是否正在同步服务端数据

  const loadVersionRef = useRef(0);

  const loadProjects = async () => {
    const version = ++loadVersionRef.current;
    const isCurrent = () => version === loadVersionRef.current;
    setIsSyncing(true);
    const userId = localStorage.getItem('userId');
    if (!userId) {
      setProjects([]);
      setIsLoading(false);
      setIsSyncing(false);
      return;
    }

    try {
      const localProjects = await getAllProjectsMetadata();
      if (!isCurrent()) return;
      setProjects(localProjects);
      setIsLoading(false);
    } catch (error) {
      console.warn('读取本地项目失败:', error);
    }

    try {
      const response = await chatApi.getSessionList(userId, 'mcpx-video-studio');
      if (!isCurrent()) return;
      const sessions = response.rows || response.data;
      if (response.code !== 200 || !Array.isArray(sessions)) return;
      const localProjects = await getAllProjectsMetadata().catch(() => []);
      if (!isCurrent()) return;
      const projectList = mergeVideoProjectSessions(sessions, localProjects);
      await Promise.all(projectList.map(({ summaryOnly, ...project }) => {
        if (summaryOnly) return;
        return cacheProjectToDB(project).catch(error => console.warn('缓存项目失败:', error));
      }));
      if (isCurrent()) setProjects(projectList);
    } catch (error) {
      console.warn('云端项目列表同步失败，保留本地项目:', error);
    } finally {
      if (isCurrent()) {
        setIsLoading(false);
        setIsSyncing(false);
      }
    }
  };

  useEffect(() => {
    void loadProjects();
    return () => { loadVersionRef.current += 1; };
  }, []);

  const handleCreate = async () => {
    setIsLoading(true);
    try {
      const newProject = await createNewProjectState();
      onOpenProject(newProject);
    } catch (error) {
      console.error('创建项目失败:', error);
      alert('创建项目失败，请重试');
    } finally {
      setIsLoading(false);
    }
  };

  const handleImportScript = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json';
    input.onchange = async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;

      setImporting(true);
      try {
        const text = await file.text();
        const importData = JSON.parse(text);

        if (!importData.project || !importData.scriptData) {
          throw new Error('无效的脚本文件格式');
        }

        const newId = 'proj_' + Date.now().toString(36);
        const importedProject: VideoGenProject = {
          id: newId,
          title: importData.project.title + ' (导入)',
          createdAt: Date.now(),
          lastModified: Date.now(),
          stage: 'script',
          targetDuration: importData.project.targetDuration || '60s',
          language: importData.project.language || '中文',
          textModel: importData.project.textModel || 'deepseek-chat',
          imageModel: importData.project.imageModel || 'z-image-turbo',
          videoModel: importData.project.videoModel,
          videoResolution: importData.project.videoResolution,
          rawScript: importData.rawScript || '',
          scriptData: importData.scriptData,
          shots: importData.shots || [],
          isParsingScript: false,
        };

        const userId = localStorage.getItem('userId');
        if (userId) {
          try {
            const sessionResponse = await chatApi.createSession({
              userId: userId,
              sessionContent: JSON.stringify(importedProject),
              sessionTitle: importedProject.title,
              remark: 'Imported MCP-X Video Studio Project',
              appId: 'mcpx-video-studio'
            });
            
            if (sessionResponse.code === 200 && sessionResponse.data) {
              const idValue = typeof sessionResponse.data === 'string' 
                ? sessionResponse.data 
                : (sessionResponse.data.id || sessionResponse.data.sessionId);
                
              if (idValue) {
                importedProject.sessionId = String(idValue);
              } else {
                console.warn('⚠️ 导入项目创建 session 响应中没有识别到 id 或 sessionId', sessionResponse.data);
                throw new Error('接口未返回有效的 sessionId');
              }
            } else {
              throw new Error(sessionResponse.msg || '创建 session 失败');
            }
          } catch (error) {
            console.error('创建 session 失败:', error);
            throw error;
          }
        } else {
          throw new Error('用户未登录，无法导入项目');
        }

        await saveProjectToDB(importedProject);
        await loadProjects();
        onOpenProject(importedProject);
      } catch (error: any) {
        console.error('导入失败:', error);
        alert(`导入脚本失败: ${error.message || '未知错误'}`);
      } finally {
        setImporting(false);
      }
    };
    input.click();
  };

  const requestDelete = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setDeleteConfirmId(id);
  };

  const cancelDelete = (e: React.MouseEvent) => {
    e.stopPropagation();
    setDeleteConfirmId(null);
  };

  const confirmDelete = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    try {
      const project = projects.find(p => p.id === id);
      
      if (project?.sessionId && 
          !project.sessionId.startsWith('temp_session_') && 
          project.sessionId !== 'undefined' && 
          project.sessionId !== 'null') {
        await chatApi.deleteSession(project.sessionId);
      }
      
      const { deleteProjectFromDB } = await import('../../services/videogenService');
      await deleteProjectFromDB(id);
      
      await loadProjects();
    } catch (error) {
      console.error("Delete failed", error);
      const updatedProjects = projects.filter(p => p.id !== id);
      setProjects(updatedProjects);
      alert("删除项目失败，但已从列表移除");
    } finally {
      setDeleteConfirmId(null);
    }
  };

  const formatDate = (ts: number) => {
    return new Date(ts).toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' });
  };

  const getStageLabel = (stage: string) => {
    switch (stage) {
      case 'script': return '剧本阶段';
      case 'assets': return '资产生成';
      case 'director': return '导演工作台';
      case 'export': return '导出阶段';
      default: return stage;
    }
  };

  return (
    <div className="min-h-screen bg-[#050505] text-zinc-300 p-8 md:p-12 font-sans selection:bg-white/20">
      <div className="max-w-7xl mx-auto">
        <button
          onClick={() => navigate('/')}
          className="mb-6 flex items-center gap-2 text-zinc-500 hover:text-white transition-colors group"
        >
          <ArrowLeft className="w-4 h-4 group-hover:-translate-x-1 transition-transform" />
          <span className="text-sm font-medium">返回创作者中心</span>
        </button>
        
        <header className="mb-16 border-b border-zinc-900 pb-8 flex items-end justify-between">
          <div>
            <h1 className="text-3xl font-light text-white tracking-tight mb-2 flex items-center gap-3">
              项目库
              <span className="text-zinc-800 text-lg">/</span>
              <span className="text-zinc-600 text-sm font-mono tracking-widest uppercase">Projects Database</span>
            </h1>
            {isSyncing && <p className="text-xs text-zinc-500">正在同步云端项目，本地记录已显示</p>}
          </div>
          <div className="flex gap-3">
            <button
              onClick={handleImportScript}
              disabled={importing}
              className="group flex items-center gap-3 px-6 py-3 bg-zinc-800 text-zinc-300 hover:bg-zinc-700 transition-colors border border-zinc-700 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {importing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Upload className="w-4 h-4" />
              )}
              <span className="font-bold text-xs tracking-widest uppercase">导入脚本</span>
            </button>
            <button
              onClick={handleCreate}
              className="group flex items-center gap-3 px-6 py-3 bg-white text-black hover:bg-zinc-200 transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span className="font-bold text-xs tracking-widest uppercase">新建项目</span>
            </button>
          </div>
        </header>

        {isLoading ? (
          <div className="flex justify-center py-20">
            <Loader2 className="w-6 h-6 text-zinc-600 animate-spin" />
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            <div
              onClick={handleCreate}
              className="group cursor-pointer border border-zinc-800 hover:border-zinc-500 bg-[#0A0A0A] flex flex-col items-center justify-center min-h-[240px] transition-all"
            >
              <div className="w-12 h-12 border border-zinc-700 flex items-center justify-center mb-6 group-hover:bg-zinc-800 transition-colors">
                <Plus className="w-5 h-5 text-zinc-500 group-hover:text-white" />
              </div>
              <span className="text-zinc-600 font-mono text-[10px] uppercase tracking-widest group-hover:text-zinc-300">Create New Project</span>
            </div>

            {projects.map((proj) => (
              <div
                key={proj.id}
                onClick={() => onOpenProject(proj, !proj.summaryOnly)}
                className="group bg-[#0A0A0A] border border-zinc-800 hover:border-zinc-600 p-0 flex flex-col cursor-pointer transition-all relative overflow-hidden h-[240px]"
              >
                {deleteConfirmId === proj.id && (
                  <div
                    className="absolute inset-0 z-20 bg-[#0A0A0A] flex flex-col items-center justify-center p-6 space-y-4 animate-in fade-in duration-200"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="w-10 h-10 bg-red-900/20 flex items-center justify-center rounded-full">
                      <AlertTriangle className="w-5 h-5 text-red-500" />
                    </div>
                    <div className="text-center">
                      <p className="text-white font-bold text-xs uppercase tracking-widest">确认删除？</p>
                      <p className="text-zinc-500 text-[10px] mt-1 font-mono">此操作无法撤销。</p>
                    </div>
                    <div className="flex gap-2 w-full pt-2">
                      <button
                        onClick={cancelDelete}
                        className="flex-1 py-3 bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white text-[10px] font-bold uppercase tracking-wider transition-colors border border-zinc-800"
                      >
                        取消
                      </button>
                      <button
                        onClick={(e) => confirmDelete(e, proj.id)}
                        className="flex-1 py-3 bg-red-900/20 hover:bg-red-900/40 text-red-400 hover:text-red-200 text-[10px] font-bold uppercase tracking-wider transition-colors border border-red-900/30"
                      >
                        删除
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex-1 p-6 relative flex flex-col">
                  <button
                    onClick={(e) => requestDelete(e, proj.id)}
                    className="absolute top-4 right-4 opacity-0 group-hover:opacity-100 p-2 hover:bg-zinc-800 text-zinc-600 hover:text-red-400 transition-all rounded-sm z-10"
                    title="删除项目"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>

                  <div className="flex-1">
                    <Folder className="w-8 h-8 text-zinc-800 mb-6 group-hover:text-zinc-500 transition-colors" />
                    <h3 className="text-sm font-bold text-white mb-2 line-clamp-1 tracking-wide">{proj.title}</h3>
                    <div className="flex flex-wrap gap-2 mb-4">
                      <span className="text-[9px] font-mono text-zinc-500 border border-zinc-800 px-1.5 py-0.5 uppercase tracking-wider">
                        {getStageLabel(proj.stage)}
                      </span>
                    </div>
                    {proj.scriptData?.logline && (
                      <p className="text-[10px] text-zinc-600 line-clamp-2 leading-relaxed font-mono border-l border-zinc-800 pl-2">
                        {proj.scriptData.logline}
                      </p>
                    )}
                  </div>
                </div>

                <div className="px-6 py-3 border-t border-zinc-900 flex items-center justify-between bg-[#080808]">
                  <div className="flex items-center gap-2 text-[9px] text-zinc-600 font-mono uppercase tracking-widest">
                    <Calendar className="w-3 h-3" />
                    {formatDate(proj.lastModified)}
                  </div>
                  <ChevronRight className="w-3 h-3 text-zinc-700 group-hover:text-white transition-colors" />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default VideoGenDashboard;
