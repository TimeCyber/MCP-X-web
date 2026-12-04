import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import VideoGenSidebar from '../components/video-gen/VideoGenSidebar';
import VideoGenDashboard from '../components/video-gen/VideoGenDashboard';
import StageScript from '../components/video-gen/StageScript';
import StageAssets from '../components/video-gen/StageAssets';
import StageDirector from '../components/video-gen/StageDirector';
import StageExport from '../components/video-gen/StageExport';
import type { VideoGenProject, VideoProjectSaveStatus } from '../types/videogen';
import { latestProjectHistory, normalizeVideoProject, parseVideoProject, selectProjectVersion } from '../services/videoProjectSync';
import { saveProjectToDB, cacheProjectToDB, loadProjectFromDB } from '../services/videogenService';
import { chatApi } from '../services/chatApi';
import { api } from '../services/api';
import { toast } from '../utils/toast';

// 邀请制遮盖页面组件
const InvitationOnlyOverlay: React.FC<{ onApply: (formData: any) => void; isSubmitting: boolean }> = ({ onApply, isSubmitting }) => {
  const [formData, setFormData] = useState({
    reason: '',
    experience: ''
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onApply(formData);
  };

  return (
    <div className="fixed inset-0 bg-black/95 backdrop-blur-md flex items-center justify-center z-50 p-4 animate-in fade-in duration-300">
      <div className="w-full max-w-xl">
        <div className="bg-[#0F1115] border border-white/10 rounded-2xl p-8 shadow-2xl relative overflow-hidden ring-1 ring-white/5">
          {/* Background decoration */}
          <div className="absolute top-0 right-0 -mt-20 -mr-20 w-80 h-80 bg-blue-500/10 rounded-full blur-3xl pointer-events-none"></div>
          <div className="absolute bottom-0 left-0 -mb-20 -ml-20 w-80 h-80 bg-purple-500/10 rounded-full blur-3xl pointer-events-none"></div>

          {/* Header */}
          <div className="text-center mb-8 relative z-10">
            <div className="inline-flex items-center justify-center p-3 bg-gradient-to-br from-blue-500/20 to-purple-600/20 rounded-2xl mb-5 ring-1 ring-white/10 shadow-lg shadow-blue-500/10">
              <div className="w-10 h-10 bg-gradient-to-br from-blue-500 to-purple-600 rounded-xl flex items-center justify-center shadow-inner">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="text-white">
                  <path d="M15 10l4.553-2.276A1 1 0 0 1 21 8.618v6.764a1 1 0 0 1-1.447.894L15 14M5 18h8a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2z" />
                  <path d="M7 10l2 2-2 2" />
                </svg>
              </div>
            </div>
            <h2 className="text-2xl font-bold text-white mb-2 tracking-tight">视频工作台申请</h2>
            <p className="text-gray-400 text-sm max-w-sm mx-auto leading-relaxed">
              为确保极致的服务体验，我们目前仅向受邀创作者开放 Video Studio 功能。
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-6 relative z-10">
            <div className="space-y-5">
              {/* Reason Input */}
              <div className="space-y-2">
                <label className="block text-sm font-medium text-gray-300 ml-1">
                  申请理由 <span className="text-blue-500">*</span>
                </label>
                <div className="relative group">
                  <textarea
                    required
                    value={formData.reason}
                    onChange={(e) => setFormData({ ...formData, reason: e.target.value })}
                    placeholder="请描述您的创作计划或商业需求..."
                    rows={4}
                    className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-transparent transition-all resize-none text-sm group-hover:bg-white/[0.07]"
                  />
                </div>
              </div>

              {/* Experience Select */}
              <div className="space-y-2">
                <label className="block text-sm font-medium text-gray-300 ml-1">
                  AI 视频创作经验
                </label>
                <div className="relative group">
                  <select
                    value={formData.experience}
                    onChange={(e) => setFormData({ ...formData, experience: e.target.value })}
                    className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-transparent transition-all text-sm appearance-none group-hover:bg-white/[0.07]"
                  >
                    <option value="" className="bg-gray-900 text-gray-400">请选择您的经验水平</option>
                    <option value="beginner" className="bg-[#1a1d24]">新手 (首次尝试)</option>
                    <option value="intermediate" className="bg-[#1a1d24]">有一定经验 (使用过类似工具)</option>
                    <option value="advanced" className="bg-[#1a1d24]">熟练 (经常创作)</option>
                    <option value="professional" className="bg-[#1a1d24]">专业 (以此为职业)</option>
                  </select>
                  {/* Custom Arrow */}
                  <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-gray-400">
                    <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
                    </svg>
                  </div>
                </div>
              </div>
            </div>

            {/* Info Box */}
            <div className="bg-blue-500/5 border border-blue-500/10 rounded-xl p-4 flex items-start gap-3">
              <div className="flex-shrink-0 w-5 h-5 rounded-full bg-blue-500/20 flex items-center justify-center text-blue-400 mt-0.5">
                <span className="text-xs font-bold">i</span>
              </div>
              <div className="space-y-1">
                <p className="text-blue-200 text-xs font-medium">审核说明</p>
                <p className="text-blue-300/70 text-xs leading-relaxed">
                  提交后通常在 1-3 个工作日内完成审核。审核通过后您将自动获得权限。
                </p>
              </div>
            </div>

            {/* Actions */}
            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={() => window.history.back()}
                disabled={isSubmitting}
                className="px-6 py-3 bg-white/5 hover:bg-white/10 disabled:opacity-50 text-gray-300 font-medium rounded-xl transition-all text-sm"
              >
                返回
              </button>

              <button
                type="submit"
                disabled={isSubmitting}
                className="flex-1 bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-500 hover:to-purple-500 disabled:opacity-70 disabled:cursor-not-allowed text-white font-medium py-3 px-6 rounded-xl shadow-lg shadow-blue-900/20 transition-all flex items-center justify-center text-sm group"
              >
                {isSubmitting ? (
                  <>
                    <svg className="animate-spin h-4 w-4 mr-2" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                    </svg>
                    提交中...
                  </>
                ) : (
                  <>
                    提交申请
                    <svg className="w-4 h-4 ml-2 group-hover:translate-x-0.5 transition-transform" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M14 5l7 7m0 0l-7 7m7-7H3" />
                    </svg>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

const VideoGenPage: React.FC = () => {
  const navigate = useNavigate();
  const [project, setProject] = useState<VideoGenProject | null>(null);
  const [saveStatus, setSaveStatus] = useState<VideoProjectSaveStatus>('saved');
  const [savingProject, setSavingProject] = useState(false);
  const [hasAccess, setHasAccess] = useState<boolean | null>(null); // null: loading, true: has access, false: no access
  const [isSubmittingApplication, setIsSubmittingApplication] = useState(false);

  const projectRef = useRef<VideoGenProject | null>(null);
  const openRequestRef = useRef(0);
  const mountedRef = useRef(true);
  const pendingLocalRef = useRef(false);
  const saveStatusRef = useRef(saveStatus);

  useEffect(() => {
    projectRef.current = project;
    saveStatusRef.current = saveStatus;
  }, [project, saveStatus]);

  // 检查登录状态
  useEffect(() => {
    const userId = localStorage.getItem('userId');
    const token = localStorage.getItem('token');
    if (!userId || !token) {
      alert('请先登录后再使用 MCP-X Video Studio 功能');
      navigate('/login');
      return;
    }
    // 暂时不验证套餐权限，直接放行
    setHasAccess(true);
  }, [navigate]);

  const persistProject = useCallback(async (snapshot: VideoGenProject) => {
    const isCurrent = () => mountedRef.current && projectRef.current === snapshot;
    if (isCurrent()) setSaveStatus('saving');
    try {
      const result = await saveProjectToDB(snapshot);
      if (isCurrent()) {
        pendingLocalRef.current = false;
        setSaveStatus(result.synced ? 'saved' : 'local');
      }
      return result;
    } catch (error) {
      if (isCurrent()) setSaveStatus('error');
      throw error;
    }
  }, []);

  useEffect(() => {
    if (!project) return;
    projectRef.current = project;
    pendingLocalRef.current = true;
    setSaveStatus('unsaved');
    // Commit locally on every edit; only network synchronization is debounced.
    void cacheProjectToDB(project).then(() => {
      if (projectRef.current !== project) return;
      pendingLocalRef.current = false;
      setSaveStatus(status => status === 'unsaved' ? 'local' : status);
    }).catch(error => {
      if (projectRef.current === project) setSaveStatus('error');
      console.error('项目本地保存失败:', error);
    });
    const timer = setTimeout(() => {
      void persistProject(project).catch(error => console.error('项目自动保存失败:', error));
    }, 1000);
    return () => clearTimeout(timer);
  }, [project, persistProject]);

  useEffect(() => {
    mountedRef.current = true;
    const flush = () => {
      if (projectRef.current) void persistProject(projectRef.current).catch(error => console.error('保存项目失败:', error));
    };
    const onVisibilityChange = () => { if (document.visibilityState === 'hidden') flush(); };
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (projectRef.current && (pendingLocalRef.current || saveStatusRef.current === 'error')) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('online', flush);
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      mountedRef.current = false;
      openRequestRef.current += 1;
      window.removeEventListener('online', flush);
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      flush();
    };
  }, [persistProject]);

  const updateProject = (updates: Partial<VideoGenProject> | ((prev: VideoGenProject | null) => VideoGenProject | null)) => {
    const projectId = project?.id;
    setProject(previous => {
      if (!previous || previous.id !== projectId) return previous;
      const next = typeof updates === 'function' ? updates(previous) : { ...previous, ...updates };
      if (!next || next === previous) return previous;
      return { ...next, id: previous.id, lastModified: Math.max(Date.now(), previous.lastModified + 1) };
    });
  };

  const setStage = (stage: 'script' | 'assets' | 'director' | 'export') => updateProject({ stage });

  const handleOpenProject = async (selected: VideoGenProject, contentAvailable = true) => {
    const request = ++openRequestRef.current;
    let loaded: Partial<VideoGenProject> = selected;
    let hasSnapshot = contentAvailable;
    try {
      const local = await loadProjectFromDB(selected.id);
      loaded = selectProjectVersion(loaded, local);
      hasSnapshot = true;
    } catch (error) {
      console.warn('未能读取项目本地缓存:', error);
    }
    // Content history also covers backends whose list rows contain only the initial snapshot.
    if (selected.sessionId) {
      try {
        const response = await chatApi.getSessionContentHistory(selected.sessionId);
        if (response.code === 200 && Array.isArray(response.data)) {
          const latest = latestProjectHistory(response.data);
          if (latest) {
            loaded = hasSnapshot ? selectProjectVersion(latest, loaded) : latest;
            hasSnapshot = true;
          }
        }
      } catch (error) {
        console.warn('读取项目云端版本失败，使用本地版本:', error);
      }
    }
    if (request !== openRequestRef.current) return;
    if (!hasSnapshot) {
      toast.error('项目正文尚未加载成功，请稍后重试');
      return;
    }
    let opened = normalizeVideoProject({ ...loaded, id: selected.id, sessionId: selected.sessionId || loaded.sessionId });
    if (!opened.sessionId || opened.sessionId.startsWith('temp_session_') || ['undefined', 'null'].includes(opened.sessionId)) {
      const userId = localStorage.getItem('userId');
      if (userId) {
        try {
          const response = await chatApi.createSession({
            userId, sessionContent: JSON.stringify(opened), sessionTitle: opened.title,
            remark: 'MCP-X Video Studio Project (Restored)', appId: 'mcpx-video-studio',
          });
          const value = typeof response.data === 'string' ? response.data : response.data?.id || response.data?.sessionId;
          if (response.code === 200 && value) opened = { ...opened, sessionId: String(value) };
        } catch (error) {
          console.warn('修复项目会话失败:', error);
        }
      }
    }
    if (request !== openRequestRef.current) return;
    projectRef.current = opened;
    setProject(opened);
  };

  const handleExitProject = async () => {
    if (savingProject) return;
    const snapshot = projectRef.current;
    if (snapshot) {
      setSavingProject(true);
      try {
        const result = await persistProject(snapshot);
        if (!result.synced) toast.warning('项目已保存到本机，云端尚未同步');
      } catch (error) {
        console.error('保存项目失败:', error);
        toast.error('项目保存失败，请保留当前页面后重试');
        return;
      } finally {
        setSavingProject(false);
      }
    }
    openRequestRef.current += 1;
    projectRef.current = null;
    pendingLocalRef.current = false;
    setProject(null);
  };

  const handleLoadHistory = async (content: string) => {
    const current = projectRef.current;
    if (!current) return;
    const history = parseVideoProject(content);
    if (!history) {
      toast.error('恢复历史版本失败：数据格式错误');
      return;
    }
    const restored = normalizeVideoProject({
      ...history, id: current.id, sessionId: current.sessionId,
      lastModified: Math.max(Date.now(), current.lastModified + 1),
    });
    projectRef.current = restored;
    setProject(restored);
    try {
      const result = await persistProject(restored);
      if (result.synced) toast.success('已恢复历史版本并同步');
      else toast.warning('历史版本已恢复到本机，云端尚未同步');
    } catch (error) {
      console.error('恢复历史版本保存失败:', error);
      toast.error('历史版本已打开，但保存失败，请保留当前页面');
    }
  };

  // 提交视频工作室访问申请
  const handleApplyForAccess = async (formData: any) => {
    setIsSubmittingApplication(true);

    try {
      // 获取用户信息用于提交申请（联系方式自动从登录信息获取）
      const nickname = localStorage.getItem('nickname') || '';
      const username = localStorage.getItem('username') || '';

      // 构建提交数据 - 使用新的feedbackType (4表示视频工作室访问申请)
      const submitData = {
        contactInfo: username || nickname, // 从登录用户信息自动获取联系方式
        contributionDescription: '申请访问MCP-X Video Studio视频工作台功能',
        detailedDescription: `申请理由：${formData.reason}\n使用经验：${formData.experience || '未填写'}\n用户申请访问MCP-X Video Studio视频工作台，希望体验AI视频生成功能。`,
        feedbackType: 4, // 新类型：视频工作室访问申请
        githubForkUrl: undefined,
        issueType: 'video_studio_access',
        releaseUrl: undefined
      };

      const result = await api.feedback.submitFeedback(submitData);

      if (result.code === 200) {
        alert('申请提交成功！我们会在1-3个工作日内审核您的申请，请耐心等待。');
        navigate('/'); // 提交成功后跳转到创作者中心
      } else {
        const errorMsg = result.msg || result.message || '提交申请失败，请稍后重试';
        alert(errorMsg);
      }
    } catch (error: any) {
      console.error('提交申请失败:', error);

      let errorMessage = '网络错误，请稍后重试';

      if (error && typeof error === 'object') {
        if (error.response && error.response.data) {
          const responseData = error.response.data;
          if (responseData.msg) {
            errorMessage = responseData.msg;
          } else if (responseData.message) {
            errorMessage = responseData.message;
          }
        } else if (error.msg) {
          errorMessage = error.msg;
        } else if (error.message) {
          errorMessage = error.message;
        }
      } else if (typeof error === 'string') {
        errorMessage = error;
      }

      alert(errorMessage);
    } finally {
      setIsSubmittingApplication(false);
    }
  };

  // 检查访问权限 - 如果还没检查完成，显示loading
  if (hasAccess === null) {
    return (
      <div className="h-screen bg-[#121212] flex items-center justify-center">
        <div className="text-center">
          <div className="inline-block animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-500 mb-4"></div>
          <p className="text-gray-400">检查访问权限...</p>
        </div>
      </div>
    );
  }

  // 如果没有访问权限，显示邀请制页面
  if (hasAccess === false) {
    return <InvitationOnlyOverlay onApply={handleApplyForAccess} isSubmitting={isSubmittingApplication} />;
  }

  // Dashboard View
  if (!project) {
    return <VideoGenDashboard onOpenProject={handleOpenProject} />;
  }

  // Render stage content
  const renderStage = () => {
    switch (project.stage) {
      case 'script':
        return <StageScript project={project} updateProject={updateProject} />;
      case 'assets':
        return <StageAssets project={project} updateProject={updateProject} />;
      case 'director':
        return <StageDirector project={project} updateProject={updateProject} savingProject={savingProject} />;
      case 'export':
        return <StageExport project={project} />;
      default:
        return <StageScript project={project} updateProject={updateProject} />;
    }
  };

  // Workspace View
  return (
    <div className="flex h-screen bg-[#121212] font-sans text-gray-100 selection:bg-indigo-500/30">
      <VideoGenSidebar
        currentStage={project.stage}
        setStage={setStage}
        onExit={handleExitProject}
        projectName={project.title}
        saveStatus={saveStatus}
        sessionId={project.sessionId}
        onLoadHistory={handleLoadHistory}
      />

      <main className="ml-72 flex-1 h-screen overflow-hidden relative">
        {/* Stage Content */}
        {renderStage()}
      </main>
    </div>
  );
};

export default VideoGenPage;
