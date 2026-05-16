import React, { useState, useEffect } from 'react';
import { tasksAPI } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import TaskComments from './TaskComments';
import TaskForm from './TaskForm';

const TaskCard = ({ task, onUpdate, showActions = false, showJoinButton = false, teamMembers = [] }) => {
  const { user } = useAuth();
  const [progress, setProgress] = useState(task.progress || 0);
  const [status, setStatus] = useState(task.status);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showEditModal, setShowEditModal] = useState(false);
  const [showComments, setShowComments] = useState(false);
  const [canStartTask, setCanStartTask] = useState(true);
  const [prerequisiteStatus, setPrerequisiteStatus] = useState([]);
  const [dependentTasks, setDependentTasks] = useState([]);
  const [showDependencies, setShowDependencies] = useState(false);
  const [subtasks, setSubtasks] = useState(task.subtasks || []);
  const [showSubtasks, setShowSubtasks] = useState(false);
  const [updatingSubtask, setUpdatingSubtask] = useState(null);
  const [prerequisitesLoading, setPrerequisitesLoading] = useState(false);
  const [prerequisiteTaskNames, setPrerequisiteTaskNames] = useState([]);
  const [uploadFileState, setUploadFileState] = useState(null);
  const [uploadingFile, setUploadingFile] = useState(false);

  useEffect(() => {
    console.log('🔄 TaskCard mounted/updated:', task.title, 'User Role:', user.role);
    checkPrerequisites();
    loadDependentTasks();
    loadSubtasks();
  }, [task]);

  useEffect(() => {
    console.log('🔄 Subtasks changed, re-checking prerequisites');
    checkPrerequisites();
  }, [subtasks]);

  const loadSubtasks = async () => {
    try {
      const response = await tasksAPI.getTaskSubtasks(task._id);
      setSubtasks(response.data.subtasks || []);
    } catch (error) {
      console.error('Error loading subtasks:', error);
      setSubtasks(task.subtasks || []);
    }
  };

  // FIXED: Universal prerequisite checking that works for all users
  const checkPrerequisites = async () => {
    console.log('🔍 [START] Checking prerequisites for:', task.title);
    console.log('🔍 User Role:', user.role);
    console.log('🔍 PrerequisiteTasks:', task.prerequisiteTasks);
    
    if (!task.isSequential || !task.prerequisiteTasks || task.prerequisiteTasks.length === 0) {
      console.log('✅ No prerequisites needed');
      setCanStartTask(true);
      setPrerequisiteStatus([]);
      setPrerequisiteTaskNames([]);
      return true;
    }

    try {
      setPrerequisitesLoading(true);
      let allCompleted = true;
      const prerequisiteDetails = [];
      const prerequisiteNames = [];

      console.log(`🔄 Checking ${task.prerequisiteTasks.length} prerequisites...`);

      // METHOD 1: Use backend API to check prerequisite completion status
      // This works for all users regardless of permissions
      try {
        console.log('🔄 Using backend prerequisite check API...');
        
        for (const prereqId of task.prerequisiteTasks) {
          const id = prereqId._id || prereqId;
          
          try {
            // Use a special endpoint that checks completion without requiring full access
            console.log(`🔍 Checking prerequisite completion: ${id}`);
            const response = await tasksAPI.checkPrerequisiteCompletion(id);
            
            if (response.data) {
              const prereqData = response.data;
              console.log(`📊 Prerequisite "${prereqData.title}" completed: ${prereqData.isCompleted}`);
              
              if (!prereqData.isCompleted) {
                allCompleted = false;
              }

              prerequisiteDetails.push({
                _id: id,
                title: prereqData.title,
                isCompleted: prereqData.isCompleted,
                status: prereqData.status,
                progress: prereqData.progress,
                completedSubtasks: prereqData.completedSubtasks || 0,
                totalSubtasks: prereqData.totalSubtasks || 0
              });
              
              prerequisiteNames.push(prereqData.title);
            }
          } catch (error) {
            console.log(`❌ Backend check failed for ${id}:`, error.message);
            
            // Fallback: Try to get basic info
            allCompleted = false;
            
            if (prereqId.title) {
              prerequisiteDetails.push({
                _id: id,
                title: prereqId.title,
                isCompleted: false,
                status: 'unknown',
                progress: 0,
                completedSubtasks: 0,
                totalSubtasks: 0
              });
              prerequisiteNames.push(prereqId.title);
            } else {
              prerequisiteNames.push('Unknown Task');
            }
          }
        }
      } catch (backendError) {
        console.log('❌ Backend prerequisite check failed, falling back to frontend methods:', backendError);
        
        // METHOD 2: Fallback to frontend checking with permission handling
        if (user.role === 'member') {
          console.log('👤 Member - using frontend fallback');
          
          for (const prereqId of task.prerequisiteTasks) {
            const id = prereqId._id || prereqId;
            
            try {
              // Try direct access (might work if member is assigned to prerequisite)
              const response = await tasksAPI.getTaskById(id);
              
              if (response.data.task) {
                const prereqTask = response.data.task;
                const isCompleted = checkTaskCompletion(prereqTask);
                
                console.log(`📊 Member direct access - "${prereqTask.title}" completed: ${isCompleted}`);
                
                if (!isCompleted) {
                  allCompleted = false;
                }

                prerequisiteDetails.push({
                  ...prereqTask,
                  isCompleted: isCompleted,
                  completedSubtasks: prereqTask.subtasks ? prereqTask.subtasks.filter(st => st.status === 'completed').length : 0,
                  totalSubtasks: prereqTask.subtasks ? prereqTask.subtasks.length : 0
                });
                
                prerequisiteNames.push(prereqTask.title);
              }
            } catch (error) {
              console.log(`❌ Member cannot access prerequisite ${id}:`, error.message);
              
              // For members who can't access, we need to be optimistic
              // Assume prerequisites might be completed by others
              // But we'll keep it locked until we can verify
              allCompleted = false;
              
              if (prereqId.title) {
                prerequisiteDetails.push({
                  _id: id,
                  title: prereqId.title,
                  isCompleted: false,
                  status: 'checking',
                  progress: 0,
                  completedSubtasks: 0,
                  totalSubtasks: 0,
                  needsVerification: true
                });
                prerequisiteNames.push(prereqId.title);
              } else {
                prerequisiteNames.push('Locked Task');
              }
            }
          }
        } else {
          // For managers/admins - use comprehensive approach
          console.log('👔 Manager/Admin - using comprehensive fallback');
          
          try {
            const allTasksResponse = await tasksAPI.getTasks({ limit: 1000 });
            const allTasks = allTasksResponse.data.tasks || [];
            console.log('📋 Loaded all tasks:', allTasks.length);

            for (const prereqId of task.prerequisiteTasks) {
              const id = prereqId._id || prereqId;
              console.log(`🔍 Looking for prerequisite: ${id}`);
              
              const prereqTask = allTasks.find(t => t._id === id);
              
              if (prereqTask) {
                console.log(`✅ Found prerequisite: ${prereqTask.title}`);
                
                const isCompleted = checkTaskCompletion(prereqTask);
                console.log(`📊 "${prereqTask.title}" completed: ${isCompleted}`);
                
                if (!isCompleted) {
                  allCompleted = false;
                }

                prerequisiteDetails.push({
                  ...prereqTask,
                  isCompleted: isCompleted,
                  completedSubtasks: prereqTask.subtasks ? prereqTask.subtasks.filter(st => st.status === 'completed').length : 0,
                  totalSubtasks: prereqTask.subtasks ? prereqTask.subtasks.length : 0
                });
                
                prerequisiteNames.push(prereqTask.title);
              } else {
                console.log(`❌ Prerequisite not found in all tasks: ${id}`);
                allCompleted = false;
                prerequisiteNames.push(prereqId.title || 'Unknown Task');
              }
            }
          } catch (allTasksError) {
            console.log('❌ Failed to load all tasks:', allTasksError);
            
            for (const prereqId of task.prerequisiteTasks) {
              const id = prereqId._id || prereqId;
              
              try {
                const response = await tasksAPI.getTaskById(id);
                
                if (response.data.task) {
                  const prereqTask = response.data.task;
                  const isCompleted = checkTaskCompletion(prereqTask);
                  
                  if (!isCompleted) {
                    allCompleted = false;
                  }

                  prerequisiteDetails.push({
                    ...prereqTask,
                    isCompleted: isCompleted,
                    completedSubtasks: prereqTask.subtasks ? prereqTask.subtasks.filter(st => st.status === 'completed').length : 0,
                    totalSubtasks: prereqTask.subtasks ? prereqTask.subtasks.length : 0
                  });
                  
                  prerequisiteNames.push(prereqTask.title);
                }
              } catch (error) {
                console.log(`❌ Individual request failed for ${id}:`, error.message);
                allCompleted = false;
                
                if (prereqId.title) {
                  prerequisiteDetails.push({
                    _id: id,
                    title: prereqId.title,
                    isCompleted: false,
                    status: 'unknown',
                    progress: 0,
                    completedSubtasks: 0,
                    totalSubtasks: 0
                  });
                  prerequisiteNames.push(prereqId.title);
                } else {
                  prerequisiteNames.push('Unknown Task');
                }
              }
            }
          }
        }
      }

      console.log('📊 FINAL RESULTS:');
      console.log('📊 All prerequisites completed:', allCompleted);
      console.log('📊 Prerequisite details:', prerequisiteDetails);
      
      setPrerequisiteStatus(prerequisiteDetails);
      setPrerequisiteTaskNames(prerequisiteNames);
      setCanStartTask(allCompleted);
      setPrerequisitesLoading(false);

      if (allCompleted) {
        console.log('🎉 ALL PREREQUISITES COMPLETED! Task UNLOCKED for all users!');
      }

      return allCompleted;
    } catch (error) {
      console.error('❌ Error in checkPrerequisites:', error);
      setCanStartTask(false);
      setPrerequisitesLoading(false);
      return false;
    }
  };

  // Helper function to check if a task is completed
  const checkTaskCompletion = (task) => {
    if (task.status === 'completed') {
      return true;
    }
    
    if (task.progress === 100) {
      return true;
    }
    
    if (task.subtasks && task.subtasks.length > 0) {
      const allSubtasksCompleted = task.subtasks.every(st => st.status === 'completed');
      return allSubtasksCompleted;
    }
    
    return false;
  };

  const forceRefreshPrerequisites = async () => {
    console.log('🔄 FORCE REFRESHING PREREQUISITES...');
    setPrerequisitesLoading(true);
    await checkPrerequisites();
  };

  const loadDependentTasks = async () => {
    if (!task.isSequential) return;

    try {
      // For members, use a different approach to load dependent tasks
      if (user.role === 'member') {
        console.log('👤 Member - skipping dependent tasks load');
        return;
      }

      const response = await tasksAPI.getTasks({ limit: 100 });
      const allTasks = response.data.tasks || [];
      
      const dependents = allTasks.filter(t => 
        t.prerequisiteTasks && t.prerequisiteTasks.some(prereq => {
          const prereqId = prereq._id || prereq;
          return prereqId === task._id;
        })
      );
      
      setDependentTasks(dependents);
    } catch (error) {
      console.error('Error loading dependent tasks:', error);
    }
  };

  // ... (keep all the existing helper functions: formatDate, isOverdue, isDueToday, getPriorityColor, getStatusColor, etc.)

  const formatDate = (date) => {
    return new Date(date).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  };

  const isOverdue = () => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const dueDate = new Date(task.dueDate);
    dueDate.setHours(0, 0, 0, 0);
    
    return dueDate < today && task.status !== 'completed';
  };

  const isDueToday = () => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const dueDate = new Date(task.dueDate);
    dueDate.setHours(0, 0, 0, 0);
    
    return dueDate.getTime() === today.getTime() && task.status !== 'completed';
  };

  const getPriorityColor = (priority) => {
    switch (priority) {
      case 'high': return 'bg-gradient-to-r from-red-100 to-red-50 text-red-800 border-red-200';
      case 'medium': return 'bg-gradient-to-r from-yellow-100 to-yellow-50 text-yellow-800 border-yellow-200';
      case 'low': return 'bg-gradient-to-r from-green-100 to-green-50 text-green-800 border-green-200';
      default: return 'bg-gradient-to-r from-gray-100 to-gray-50 text-gray-800 border-gray-200';
    }
  };

  const getStatusColor = (status) => {
    switch (status) {
      case 'completed': return 'bg-gradient-to-r from-green-100 to-green-50 text-green-800 border-green-200';
      case 'in-progress': return 'bg-gradient-to-r from-blue-100 to-blue-50 text-blue-800 border-blue-200';
      case 'todo': return 'bg-gradient-to-r from-gray-100 to-gray-50 text-gray-800 border-gray-200';
      default: return 'bg-gradient-to-r from-gray-100 to-gray-50 text-gray-800 border-gray-200';
    }
  };

  const getPrerequisiteCompletionRate = () => {
    if (!prerequisiteStatus.length) return 100;
    const completed = prerequisiteStatus.filter(p => p.isCompleted).length;
    return Math.round((completed / prerequisiteStatus.length) * 100);
  };

  const getIncompletePrerequisites = () => {
    if (!prerequisiteStatus.length) return [];
    return prerequisiteStatus.filter(prereq => !prereq.isCompleted);
  };

  const renderPrerequisiteDescription = () => {
    console.log('🔍 [RENDER] Prerequisite check for:', task.title);
    console.log('🔍 [RENDER] canStartTask:', canStartTask);
    console.log('🔍 [RENDER] prerequisiteStatus:', prerequisiteStatus);

    // Only show if task is sequential AND has prerequisites AND cannot start yet
    if (!task.isSequential || !task.prerequisiteTasks || task.prerequisiteTasks.length === 0 || canStartTask) {
      console.log('✅ [RENDER] No prerequisite message needed');
      return null;
    }

    if (prerequisitesLoading) {
      return (
        <div className="mb-4 p-4 bg-gradient-to-r from-blue-50 to-blue-100 border-2 border-blue-300 rounded-2xl shadow-md">
          <div className="flex items-center gap-3">
            <div className="flex-shrink-0">
              <div className="w-10 h-10 bg-gradient-to-br from-blue-400 to-blue-600 rounded-full flex items-center justify-center shadow-lg">
                <svg className="w-5 h-5 text-white animate-spin" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 2v4m0 12v4m8-10h-4M6 12H2m15.364-7.364l-2.828 2.828M7.464 17.536l-2.828 2.828m12.728 0l-2.828-2.828M7.464 6.464L4.636 3.636" />
                </svg>
              </div>
            </div>
            <div className="flex-1">
              <h4 className="text-lg font-bold text-blue-900 mb-1">Checking Prerequisites...</h4>
              <p className="text-sm text-blue-700">Verifying task completion status...</p>
            </div>
          </div>
        </div>
      );
    }

    const incompletePrereqs = getIncompletePrerequisites();
    const completionRate = getPrerequisiteCompletionRate();
    
    console.log('🔍 [RENDER] Incomplete prerequisites:', incompletePrereqs.length);
    console.log('🔍 [RENDER] Completion rate:', completionRate + '%');

    // Check if there are prerequisites that need verification
    const needsVerification = incompletePrereqs.some(prereq => prereq.needsVerification);

    return (
      <div className="mb-4 p-5 bg-gradient-to-r from-amber-50 via-orange-50 to-red-50 border-2 border-orange-300 rounded-2xl shadow-md">
        <div className="flex items-start gap-4">
          <div className="flex-shrink-0 mt-1">
            <div className="w-12 h-12 bg-gradient-to-br from-orange-400 to-red-500 rounded-full flex items-center justify-center shadow-lg">
              <svg className="w-7 h-7 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
              </svg>
            </div>
          </div>
          
          <div className="flex-1">
            <h4 className="text-xl font-extrabold text-orange-900 mb-3 flex items-center">
              <span className="mr-2">🔒</span>
              PREREQUISITE REQUIRED
            </h4>
            
            <div className="bg-white/80 backdrop-blur-sm p-4 rounded-xl border-2 border-orange-200 mb-3 shadow-sm">
              <p className="text-base font-semibold text-gray-800 leading-relaxed">
                Complete {task.prerequisiteTasks.length} prerequisite task{task.prerequisiteTasks.length > 1 ? 's' : ''} to unlock "{task.title}".
              </p>
              {needsVerification && (
                <div className="mt-2 p-3 bg-blue-50 border border-blue-200 rounded-lg">
                  <p className="text-sm text-blue-800">
                    <strong>Note:</strong> Some prerequisites need verification. They might be completed by other team members.
                  </p>
                </div>
              )}
            </div>

            {incompletePrereqs.length > 0 ? (
              <div className="space-y-2">
                <p className="text-sm font-medium text-orange-800 mb-2">📋 Incomplete Prerequisites:</p>
                <div className="bg-white/60 backdrop-blur-sm p-3 rounded-xl border border-orange-200">
                  <ul className="space-y-2">
                    {incompletePrereqs.map((prereq, index) => (
                      <li key={prereq._id} className="flex items-center justify-between p-2 bg-white rounded-lg border border-orange-100 shadow-sm">
                        <div className="flex items-center gap-2">
                          <span className="text-orange-500 font-bold">{index + 1}.</span>
                          <span className="font-semibold text-gray-800">{prereq.title}</span>
                          {prereq.needsVerification && (
                            <span className="text-xs bg-blue-100 text-blue-800 px-2 py-1 rounded-full border border-blue-300">
                              🔄 Verifying
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          {prereq.totalSubtasks > 0 && !prereq.needsVerification && (
                            <span className="text-xs text-gray-500 bg-gray-100 px-2 py-1 rounded-full border">
                              📋 {prereq.completedSubtasks}/{prereq.totalSubtasks} subtasks
                            </span>
                          )}
                          <span className={`text-xs px-3 py-1 rounded-full font-medium border-2 ${
                            prereq.isCompleted 
                              ? 'bg-green-100 text-green-800 border-green-300' 
                              : prereq.needsVerification
                              ? 'bg-blue-100 text-blue-800 border-blue-300'
                              : prereq.status === 'in-progress'
                              ? 'bg-yellow-100 text-yellow-800 border-yellow-300'
                              : 'bg-red-100 text-red-800 border-red-300'
                          }`}>
                            {prereq.isCompleted ? '✅ Complete' : 
                             prereq.needsVerification ? '🔄 Checking' :
                             prereq.status === 'in-progress' ? `🔄 ${prereq.progress}%` : 
                             '❌ Not Ready'}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            ) : (
              <div className="bg-green-50 border border-green-200 rounded-xl p-4 mb-3">
                <div className="flex items-center gap-2">
                  <span className="text-green-600 text-lg">✅</span>
                  <span className="text-green-800 font-medium">All prerequisites appear to be completed!</span>
                </div>
                <p className="text-sm text-green-700 mt-1">
                  If the task is still locked, try refreshing the status.
                </p>
              </div>
            )}

            <div className="mt-3 flex items-center gap-2 text-sm text-orange-800 bg-orange-100 px-4 py-3 rounded-xl border-2 border-orange-300 shadow-sm">
              <svg className="h-5 w-5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <span className="font-medium">
                Complete all prerequisites to unlock this task ({completionRate}% ready)
              </span>
            </div>

            <div className="mt-3 flex justify-between items-center">
              <span className="text-sm text-orange-700 font-medium">
                Progress: {completionRate}% ready
              </span>
              <div className="flex gap-2">
                <button
                  onClick={forceRefreshPrerequisites}
                  disabled={prerequisitesLoading}
                  className="text-sm bg-orange-500 text-white px-4 py-2 rounded-lg hover:bg-orange-600 disabled:opacity-50 transition-colors"
                >
                  {prerequisitesLoading ? '🔄 Checking...' : '🔄 Refresh Status'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  };

  // ... (keep all the existing functions: handleSubtaskStatusChange, calculateProgressFromSubtasks, etc.)

  const handleSubtaskStatusChange = async (subtaskId, newStatus) => {
    try {
      setUpdatingSubtask(subtaskId);
      setError('');

      await tasksAPI.updateSubtask(task._id, subtaskId, { status: newStatus });
      
      await loadSubtasks();
      await forceRefreshPrerequisites();
      
      if (onUpdate) onUpdate();
    } catch (error) {
      setError(error.response?.data?.error || 'Failed to update subtask');
    } finally {
      setUpdatingSubtask(null);
    }
  };

  const calculateProgressFromSubtasks = () => {
    if (subtasks.length === 0) return task.progress || 0;
    const completed = subtasks.filter(st => st.status === 'completed').length;
    return Math.round((completed / subtasks.length) * 100);
  };

  const isTaskCompleted = () => {
    if (subtasks.length === 0) return status === 'completed';
    return subtasks.every(st => st.status === 'completed');
  };

  const validateSequentialConstraints = async (newProgress, newStatus) => {
    if (!task.isSequential || !task.prerequisiteTasks || task.prerequisiteTasks.length === 0) {
      return { isValid: true, error: null };
    }

    const prerequisitesCompleted = await checkPrerequisites();
    
    if (!prerequisitesCompleted) {
      const attemptingProgress = newProgress > 0;
      const attemptingStatusChange = newStatus && newStatus !== 'todo';
      
      if (attemptingProgress || attemptingStatusChange) {
        const completionRate = getPrerequisiteCompletionRate();
        const incompleteTasks = getIncompletePrerequisites().map(p => p.title);
        return {
          isValid: false,
          error: `🔒 Cannot start this sequential task. Complete these prerequisites first: ${incompleteTasks.join(', ')} (${completionRate}% ready)`
        };
      }
    }

    return { isValid: true, error: null };
  };

  const getAvailableStatusOptions = () => {
    if (status === 'completed') {
      return [{ value: 'completed', label: 'Completed ✅' }];
    }
    
    const options = [];
    
    if (task.isSequential && !canStartTask) {
      const incompleteTasks = getIncompletePrerequisites().map(p => p.title);
      return [{ 
        value: 'todo', 
        label: `🔒 Complete prerequisites first: ${incompleteTasks.join(', ')}` 
      }];
    }
    
    if (status === 'todo') {
      options.push({ value: 'todo', label: '📝 To Do' });
      if (progress > 0 && canStartTask) {
        options.push({ value: 'in-progress', label: '🔄 In Progress' });
      }
    } else if (status === 'in-progress') {
      if (progress === 0) {
        options.push({ value: 'todo', label: '📝 To Do' });
      }
      options.push({ value: 'in-progress', label: '🔄 In Progress' });
    }
    
    if (progress === 100) {
      options.push({ value: 'completed', label: '✅ Completed' });
    }
    
    return options;
  };

  const handleProgressChange = async (newProgress) => {
    if (task.status === 'completed' && newProgress < 100) {
      setError('Cannot reduce progress of a completed task');
      return;
    }

    if (subtasks.length > 0) {
      setError('Progress is automatically calculated from completed subtasks');
      return;
    }

    const validation = await validateSequentialConstraints(newProgress, null);
    if (!validation.isValid) {
      setError(validation.error);
      setProgress(task.progress || 0);
      return;
    }

    try {
      setLoading(true);
      setError('');
      
      const response = await tasksAPI.updateTaskProgress(task._id, { progress: newProgress });
      
      setProgress(newProgress);
      
      if (response.data?.task?.status) {
        setStatus(response.data.task.status);
      } else {
        if (newProgress === 100 && status !== 'completed') {
          setStatus('completed');
          setError('');
          setTimeout(() => {
            setError('🎉 Task completed! Dependent tasks are now unlocked.');
            setTimeout(() => setError(''), 3000);
          }, 500);
        } else if (newProgress > 0 && newProgress < 100 && status === 'todo') {
          setStatus('in-progress');
        } else if (newProgress === 0 && status !== 'completed') {
          setStatus('todo');
        }
      }
      
      if (onUpdate) onUpdate();
      
      await forceRefreshPrerequisites();
      await loadDependentTasks();
      
    } catch (error) {
      const errorMessage = error.response?.data?.error || 'Failed to update progress';
      setError(errorMessage);
      setProgress(task.progress || 0);
    } finally {
      setLoading(false);
    }
  };

  const handleStatusChange = async (newStatus) => {
    if (subtasks.length > 0) {
      setError('Status is automatically updated when all subtasks are completed');
      return;
    }

    const validation = await validateSequentialConstraints(null, newStatus);
    if (!validation.isValid) {
      setError(validation.error);
      return;
    }

    try {
      setLoading(true);
      setError('');
      
      let progressUpdate = progress;
      
      if (newStatus === 'completed') {
        progressUpdate = 100;
      } else if (newStatus === 'in-progress' && progress === 0) {
        progressUpdate = 1;
      } else if (newStatus === 'todo' && status === 'in-progress' && progress > 0) {
        setError('Cannot change status to "To Do" when progress is greater than 0. Set progress to 0 first.');
        setLoading(false);
        return;
      }

      await tasksAPI.updateTask(task._id, { 
        status: newStatus,
        progress: progressUpdate
      });
      
      setStatus(newStatus);
      setProgress(progressUpdate);
      
      if (newStatus === 'completed') {
        setTimeout(() => {
          setError('🎉 Task completed! Dependent tasks are now unlocked.');
          setTimeout(() => setError(''), 3000);
        }, 500);
      }
      
      if (onUpdate) onUpdate();
      
      await forceRefreshPrerequisites();
      await loadDependentTasks();
      
    } catch (error) {
      const errorMessage = error.response?.data?.error || 'Failed to update status';
      setError(errorMessage);
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteTask = async () => {
    if (dependentTasks.length > 0) {
      const dependentNames = dependentTasks.map(t => t.title).join(', ');
      if (!window.confirm(`⚠️ This task has dependent tasks: ${dependentNames}\n\nDeleting this task will remove the sequential dependency. Are you sure you want to continue?`)) {
        return;
      }
    }
    
    if (window.confirm('Are you sure you want to delete this task? This action cannot be undone.')) {
      try {
        setLoading(true);
        setError('');
        await tasksAPI.deleteTask(task._id);
        if (onUpdate) onUpdate();
      } catch (error) {
        setError(error.response?.data?.error || 'Failed to delete task');
      } finally {
        setLoading(false);
      }
    }
  };

  const handleJoinTask = async () => {
    try {
      setLoading(true);
      setError('');
      
      if (!task.inviteCode) {
        throw new Error('No invite code available for this task');
      }
      
      await tasksAPI.joinTask(task.inviteCode);
      if (onUpdate) onUpdate();
    } catch (error) {
      setError(error.response?.data?.error || 'Failed to join task');
    } finally {
      setLoading(false);
    }
  };

  const handleFileUploadChange = (e) => {
    setUploadFileState(e.target.files?.[0] || null);
  };

  const handleUploadAndComplete = async () => {
    if (!uploadFileState) {
      setError('Please select a file to upload');
      return;
    }

    try {
      setUploadingFile(true);
      setError('');
      await tasksAPI.uploadFile(task._id, uploadFileState, true);
      setStatus('completed');
      setProgress(100);
      setUploadFileState(null);
      if (onUpdate) onUpdate();
    } catch (error) {
      setError(error.message || 'Failed to upload file and complete task');
    } finally {
      setUploadingFile(false);
    }
  };

  const handleEditSubmit = async () => {
    setShowEditModal(false);
    if (onUpdate) {
      setTimeout(() => {
        onUpdate();
      }, 100);
    }
  };

  const canEditTask = () => {
    return user.role === 'admin' || 
           user.role === 'manager' || 
           task.assignedTo?.some(assignee => assignee._id === user.id);
  };

  const isTaskManager = () => {
    return user.role === 'manager' && (task.managerId?._id === user.id);
  };

  const canViewComments = () => {
    return canEditTask() || task.assignedTo?.some(assignee => assignee._id === user.id);
  };

  const getSequentialStatusIcon = () => {
    if (!task.isSequential) return null;
    
    if (canStartTask) {
      return status === 'completed' ? '✅' : '🔓';
    } else {
      return '🔒';
    }
  };

  const isProgressDisabled = () => {
    return loading || 
           status === 'completed' || 
           (task.isSequential && !canStartTask) ||
           subtasks.length > 0;
  };

  const renderSubtasks = () => {
    if (!showSubtasks) return null;

    return (
      <div className="mt-4 p-4 bg-gradient-to-r from-gray-50 to-blue-50 border border-gray-200 rounded-xl shadow-sm">
        <div className="flex items-center justify-between mb-3">
          <h4 className="text-sm font-semibold text-gray-900 flex items-center">
            <svg className="h-4 w-4 mr-2 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v10a2 2 0 002 2h8a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
            </svg>
            Subtasks ({subtasks.filter(st => st.status === 'completed').length}/{subtasks.length} completed)
          </h4>
          <div className="text-xs text-gray-500 bg-white px-2 py-1 rounded-full border border-gray-200">
            Auto-progress: {calculateProgressFromSubtasks()}%
          </div>
        </div>

        {subtasks.length === 0 ? (
          <p className="text-sm text-gray-500 text-center py-4 bg-white rounded-lg border border-gray-200">
            No subtasks defined for this task.
          </p>
        ) : (
          <div className="space-y-2">
            {subtasks.map((subtask) => (
              <div key={subtask._id} className="flex items-center justify-between p-3 bg-white border border-gray-200 rounded-lg shadow-sm hover:shadow-md transition-all duration-200">
                <div className="flex items-center space-x-3 flex-1">
                  <button
                    onClick={() => handleSubtaskStatusChange(
                      subtask._id, 
                      subtask.status === 'completed' ? 'todo' : 'completed'
                    )}
                    disabled={updatingSubtask === subtask._id}
                    className={`w-5 h-5 rounded-full border-2 flex items-center justify-center transition-all duration-200 ${
                      subtask.status === 'completed' 
                        ? 'bg-gradient-to-br from-green-500 to-green-600 border-green-500 text-white shadow-sm' 
                        : 'border-gray-300 hover:border-green-400 bg-white'
                    } disabled:opacity-50`}
                  >
                    {subtask.status === 'completed' && (
                      <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                      </svg>
                    )}
                  </button>
                  
                  <div className="flex-1">
                    <div className="flex items-center space-x-2 flex-wrap">
                      <span className={`text-sm font-medium ${
                        subtask.status === 'completed' ? 'text-gray-500 line-through' : 'text-gray-900'
                      }`}>
                        {subtask.title}
                      </span>
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${
                        subtask.priority === 'high' ? 'bg-red-100 text-red-800 border-red-200' :
                        subtask.priority === 'medium' ? 'bg-yellow-100 text-yellow-800 border-yellow-200' :
                        'bg-green-100 text-green-800 border-green-200'
                      }`}>
                        {subtask.priority}
                      </span>
                    </div>
                    <p className="text-xs text-gray-500 mt-1">
                      {subtask.assignedTo?.name || 'Unassigned'} • {subtask.estimatedHours > 0 ? `${subtask.estimatedHours}h` : 'No estimate'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center space-x-2 ml-3">
                  <span className={`text-xs px-2 py-1 rounded-full border ${
                    subtask.status === 'completed' ? 'bg-green-100 text-green-800 border-green-200' :
                    subtask.status === 'in-progress' ? 'bg-blue-100 text-blue-800 border-blue-200' :
                    'bg-gray-100 text-gray-800 border-gray-200'
                  }`}>
                    {subtask.status.replace('-', ' ')}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}

        {subtasks.length > 0 && (
          <div className="mt-4">
            <div className="flex justify-between items-center mb-2">
              <span className="text-xs font-medium text-gray-700">Overall Progress</span>
              <span className="text-xs text-gray-500">
                {calculateProgressFromSubtasks()}% complete
              </span>
            </div>
            <div className="w-full bg-gray-200 rounded-full h-2 shadow-inner">
              <div
                className="h-2 rounded-full bg-gradient-to-r from-green-500 to-green-600 transition-all duration-500 shadow-sm"
                style={{ width: `${calculateProgressFromSubtasks()}%` }}
              />
            </div>
            <p className="text-xs text-gray-500 mt-1 text-center">
              {subtasks.filter(st => st.status === 'completed').length} of {subtasks.length} subtasks completed
              {isTaskCompleted() && ' • ✅ Task Complete!'}
            </p>
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      <div className={`bg-white rounded-2xl shadow-lg border-l-4 ${
        isOverdue() ? 'border-red-500 bg-gradient-to-r from-red-50/50 to-white' : 
        isDueToday() ? 'border-yellow-500 bg-gradient-to-r from-yellow-50/50 to-white' :
        task.priority === 'high' ? 'border-red-400 bg-gradient-to-r from-red-50/30 to-white' : 
        task.priority === 'medium' ? 'border-yellow-400 bg-gradient-to-r from-yellow-50/30 to-white' : 
        'border-green-400 bg-gradient-to-r from-green-50/30 to-white'
      } p-6 mb-4 transition-all duration-300 hover:shadow-xl hover:-translate-y-0.5`}>
        
        {error && (
          <div className={`mb-4 p-4 rounded-xl border ${
            error.includes('🎉') ? 'bg-gradient-to-r from-green-50 to-emerald-50 border-green-200' : 'bg-gradient-to-r from-red-50 to-orange-50 border-red-200'
          }`}>
            <p className={`text-sm font-medium ${
              error.includes('🎉') ? 'text-green-800' : 'text-red-800'
            }`}>{error}</p>
            <button 
              onClick={() => setError('')}
              className={`mt-2 text-xs hover:underline px-3 py-1 rounded-lg ${
                error.includes('🎉') ? 'text-green-600 hover:text-green-800 bg-green-100' : 'text-red-600 hover:text-red-800 bg-red-100'
              } transition-colors duration-200`}
            >
              Dismiss
            </button>
          </div>
        )}

        {/* DEBUG PANEL */}
        

        <div className="flex justify-between items-start mb-4">
          <div className="flex-1">
            <div className="flex items-center gap-3 mb-2 flex-wrap">
              <h3 className="text-xl font-bold text-gray-900">{task.title}</h3>
              
              <span className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-medium border ${getPriorityColor(task.priority)}`}>
                {task.priority} priority
              </span>
              
              <span className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-medium border ${getStatusColor(status)}`}>
                {status === 'todo' ? '📝 To Do' : status === 'in-progress' ? '🔄 In Progress' : '✅ Completed'}
              </span>
              
              {task.isSequential && (
                <span className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-medium border ${
                  canStartTask ? 'bg-gradient-to-r from-blue-100 to-blue-50 text-blue-800 border-blue-200' : 'bg-gradient-to-r from-orange-100 to-orange-50 text-orange-800 border-orange-200'
                }`}>
                  {canStartTask ? '🔓' : '🔒'} Sequential #{task.sequentialOrder || 1}
                </span>
              )}
              
              {subtasks.length > 0 && (
                <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-medium bg-gradient-to-r from-purple-100 to-purple-50 text-purple-800 border border-purple-200">
                  📋 {subtasks.length} Subtasks
                </span>
              )}
              
              {isDueToday() && (
                <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-medium bg-gradient-to-r from-yellow-100 to-yellow-50 text-yellow-800 border border-yellow-200">
                  📅 Due Today
                </span>
              )}
              
              {isOverdue() && (
                <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-medium bg-gradient-to-r from-red-100 to-red-50 text-red-800 border border-red-200">
                  ⚠️ Overdue
                </span>
              )}
            </div>
            
            {/* Render prerequisite description */}
            {renderPrerequisiteDescription()}
            
            <p className="text-gray-600 mb-3">{task.description}</p>
            
            {task.createdBy && (
              <div className="flex items-center text-sm text-gray-500 mb-2">
                <svg className="h-4 w-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                </svg>
                <span>Created by: {task.createdBy.name}</span>
              </div>
            )}
            
            <div className="flex items-center gap-4 text-sm text-gray-500 mb-3">
              <div className="flex items-center">
                <svg className="h-4 w-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
                <span className={
                  isOverdue() ? 'text-red-600 font-medium' : 
                  isDueToday() ? 'text-yellow-600 font-medium' : 
                  'text-gray-600'
                }>
                  Due: {formatDate(task.dueDate)}
                  {isDueToday() && ' (Today)'}
                  {isOverdue() && ' (Overdue)'}
                </span>
              </div>
              
              {task.assignedTo && task.assignedTo.length > 0 && (
                <div className="flex items-center">
                  <svg className="h-4 w-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                  </svg>
                  <span>Assigned to: {task.assignedTo.map(a => a.name).join(', ')}</span>
                </div>
              )}
            </div>

            {subtasks.length > 0 && (
              <div className="flex items-center justify-between mb-4">
                <button
                  onClick={() => setShowSubtasks(!showSubtasks)}
                  className="flex items-center text-sm text-indigo-600 hover:text-indigo-800 font-medium bg-indigo-50 px-3 py-2 rounded-lg hover:bg-indigo-100 transition-all duration-200"
                >
                  <svg className={`h-4 w-4 mr-1 transition-transform duration-200 ${showSubtasks ? 'rotate-90' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                  </svg>
                  📋 {subtasks.length} Subtasks ({calculateProgressFromSubtasks()}% complete)
                </button>
                <span className="text-xs text-gray-500 bg-white px-2 py-1 rounded-full border border-gray-200">
                  Auto-progress: {calculateProgressFromSubtasks()}%
                </span>
              </div>
            )}

            {renderSubtasks()}

           {/* {showActions && canEditTask() && subtasks.length > 0 && (
              <div className="mb-4 p-4 bg-gradient-to-r from-blue-50 to-cyan-50 border border-blue-200 rounded-xl">
                <div className="flex items-center">
                  <svg className="h-4 w-4 text-blue-600 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  <p className="text-sm text-blue-700">
                    <strong>Auto-Progress Enabled:</strong> Progress is automatically calculated from completed subtasks. 
                    Complete subtasks to update progress. Task will be marked complete when all subtasks are done.
                  </p>
                </div>
              </div>
            )}*/}

            {showActions && canEditTask() && subtasks.length === 0 && (
              <div className="mb-4">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm font-medium text-gray-700">Progress</span>
                  <span className={`text-sm font-medium ${
                    progress === 100 ? 'text-green-600' : 
                    task.isSequential && !canStartTask ? 'text-red-600' :
                    'text-gray-500'
                  }`}>
                    {progress}% {task.isSequential && !canStartTask ? '(LOCKED)' : ''}
                  </span>
                </div>
                
                <div className="w-full bg-gray-200 rounded-full h-3 mb-3 overflow-hidden shadow-inner">
                  <div
                    className={`h-3 rounded-full transition-all duration-500 ease-out ${
                      progress === 100 ? 'bg-gradient-to-r from-green-500 to-green-600' : 
                      task.isSequential && !canStartTask ? 'bg-gradient-to-r from-red-400 to-red-500' :
                      progress > 0 ? 'bg-gradient-to-r from-indigo-500 to-purple-600' : 'bg-gray-300'
                    } shadow-md`}
                    style={{ width: `${progress}%` }}
                  />
                </div>
                
                <div className="relative">
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={progress}
                    onChange={(e) => {
                      const newProgress = parseInt(e.target.value);
                      setProgress(newProgress);
                    }}
                    onMouseUp={(e) => handleProgressChange(parseInt(e.target.value))}
                    onTouchEnd={(e) => handleProgressChange(parseInt(e.target.value))}
                    disabled={isProgressDisabled()}
                    className={`w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer slider ${
                      isProgressDisabled() ? 'opacity-50 cursor-not-allowed' : 'hover:bg-gray-300'
                    }`}
                    style={{
                      background: `linear-gradient(to right, ${
                        progress === 100 ? '#10b981' : 
                        task.isSequential && !canStartTask ? '#ef4444' :
                        '#6366f1'
                      } 0%, ${
                        progress === 100 ? '#10b981' : 
                        task.isSequential && !canStartTask ? '#ef4444' :
                        '#6366f1'
                      } ${progress}%, #e5e7eb ${progress}%, #e5e7eb 100%)`
                    }}
                  />
                </div>
                
                <div className="flex gap-2 mt-3">
                  {[0, 25, 50, 75, 100].map((value) => (
                    <button
                      key={value}
                      onClick={() => handleProgressChange(value)}
                      disabled={isProgressDisabled() || (status === 'completed' && value < 100)}
                      className={`px-3 py-1.5 text-xs rounded-lg font-medium transition-all duration-200 ${
                        progress === value 
                          ? value === 100 ? 'bg-gradient-to-r from-green-600 to-green-700 text-white shadow-lg' : 'bg-gradient-to-r from-indigo-600 to-purple-600 text-white shadow-lg'
                          : isProgressDisabled() ? 'bg-gray-200 text-gray-400' : 'bg-gray-100 text-gray-600 hover:bg-gray-200 hover:text-gray-800 border border-gray-200'
                      } disabled:opacity-50 disabled:cursor-not-allowed`}
                    >
                      {value === 0 ? 'Reset' : value === 100 ? 'Complete' : `${value}%`}
                    </button>
                  ))}
                </div>

                {task.isSequential && !canStartTask && (
                  <div className="mt-3 p-3 bg-gradient-to-r from-red-50 to-orange-50 border border-red-200 rounded-xl">
                    <p className="text-xs text-red-700 flex items-center font-medium">
                      <svg className="h-4 w-4 mr-1" fill="currentColor" viewBox="0 0 20 20">
                        <path d="M5 9V7a5 5 0 0110 0v2a2 2 0 012 2v5a2 2 0 01-2 2H5a2 2 0 01-2-2v-5a2 2 0 012-2z"/>
                      </svg>
                      🔒 SEQUENTIAL TASK LOCKED: Complete ALL prerequisite tasks to unlock progress ({getPrerequisiteCompletionRate()}% ready)
                    </p>
                  </div>
                )}
              </div>
            )}

            {isTaskManager() && task.inviteCode && (
              <div className="mb-3 p-3 bg-gradient-to-r from-gray-50 to-blue-50 rounded-xl border border-gray-200">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-sm font-medium text-gray-700">Invite Code: </span>
                    <span className="font-mono text-sm bg-white px-3 py-1 rounded-lg border border-gray-300 select-all shadow-sm">
                      {task.inviteCode}
                    </span>
                  </div>
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(task.inviteCode);
                      setError('📋 Invite code copied to clipboard!');
                      setTimeout(() => setError(''), 2000);
                    }}
                    className="ml-2 text-indigo-600 hover:text-indigo-800 text-sm px-3 py-1 bg-white border border-indigo-300 rounded-lg hover:bg-indigo-50 transition-all duration-200 shadow-sm hover:shadow-md"
                  >
                    📋 Copy
                  </button>
                </div>
              </div>
            )}

            <div className="flex items-center gap-4 mt-4">
              {canViewComments() && (
                <button
                  onClick={() => setShowComments(!showComments)}
                  className="flex items-center text-sm text-gray-600 hover:text-gray-800 transition-colors duration-200 bg-gray-100 px-3 py-2 rounded-lg hover:bg-gray-200"
                >
                  <svg className="h-4 w-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-3.582 8-8 8a8.959 8.959 0 01-2.765-.412l-3.736 1.24a.95.95 0 01-1.24-.88c-.042-.352-.042-.674.001-1.026L7.295 15.6A7.936 7.936 0 013 12a8 8 0 0116 0z" />
                  </svg>
                  💬 Comments
                </button>
              )}
              
              {subtasks.length > 0 && (
                <button
                  onClick={() => setShowSubtasks(!showSubtasks)}
                  className="flex items-center text-sm text-indigo-600 hover:text-indigo-800 transition-colors duration-200 bg-indigo-50 px-3 py-2 rounded-lg hover:bg-indigo-100"
                >
                  <svg className="h-4 w-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v10a2 2 0 002 2h8a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                  </svg>
                  {showSubtasks ? '📋 Hide Subtasks' : '📋 Show Subtasks'}
                </button>
              )}
              
              {task.isSequential && (prerequisiteStatus.length > 0 || dependentTasks.length > 0) && user.role !== 'member' && (
                <button
                  onClick={() => setShowDependencies(!showDependencies)}
                  className="flex items-center text-sm text-blue-600 hover:text-blue-800 transition-colors duration-200 bg-blue-50 px-3 py-2 rounded-lg hover:bg-blue-100"
                >
                  <svg className="h-4 w-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
                  </svg>
                  🔗 Dependencies
                </button>
              )}
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-col gap-2 ml-4">
            {showActions && canEditTask() && (
              <>
                <select
                  value={status}
                  onChange={(e) => handleStatusChange(e.target.value)}
                  disabled={loading || (task.isSequential && !canStartTask) || subtasks.length > 0}
                  className={`text-sm border-gray-300 rounded-xl shadow-sm focus:ring-indigo-500 focus:border-indigo-500 transition-all duration-200 ${
                    (task.isSequential && !canStartTask) || subtasks.length > 0 ? 'opacity-50 cursor-not-allowed bg-red-50 border-red-300' : 'hover:border-gray-400 bg-white'
                  } px-3 py-2 border`}
                  title={
                    subtasks.length > 0 ? 
                    'Status is automatically updated when all subtasks are completed' :
                    task.isSequential && !canStartTask ? 
                    'Complete all prerequisites to unlock status changes' : ''
                  }
                >
                  {getAvailableStatusOptions().map(option => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>

                {/* File Upload for Task Completion */}
                {status !== 'completed' && (
                  <div className="flex items-center gap-1">
                    <label htmlFor={`file-upload-${task._id}`} className="text-sm bg-green-600 hover:bg-green-700 text-white px-2 py-2 rounded-lg cursor-pointer transition-all duration-200 flex items-center justify-center flex-1">
                      <svg className="h-4 w-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                      </svg>
                      Upload
                    </label>
                    <input
                      id={`file-upload-${task._id}`}
                      type="file"
                      onChange={handleFileUploadChange}
                      className="hidden"
                    />
                    {uploadFileState && (
                      <button
                        onClick={handleUploadAndComplete}
                        disabled={uploadingFile}
                        className="text-xs bg-blue-600 hover:bg-blue-700 text-white px-2 py-2 rounded-lg transition-all duration-200 disabled:opacity-50"
                      >
                        {uploadingFile ? 'Uploading...' : '✓'}
                      </button>
                    )}
                  </div>
                )}
                
                {isTaskManager() && (
                  <>
                    <button
                      onClick={() => setShowEditModal(true)}
                      disabled={loading}
                      className="px-4 py-2 text-sm bg-gradient-to-r from-blue-600 to-blue-700 text-white rounded-xl hover:from-blue-700 hover:to-blue-800 disabled:opacity-50 flex items-center justify-center transition-all duration-200 shadow-lg hover:shadow-xl"
                    >
                      <svg className="h-4 w-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                      </svg>
                      ✏️ Edit
                    </button>
                    <button
                      onClick={handleDeleteTask}
                      disabled={loading}
                      className="px-4 py-2 text-sm bg-gradient-to-r from-red-600 to-red-700 text-white rounded-xl hover:from-red-700 hover:to-red-800 disabled:opacity-50 flex items-center justify-center transition-all duration-200 shadow-lg hover:shadow-xl"
                    >
                      <svg className="h-4 w-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                      </svg>
                      {loading ? '🗑️ Deleting...' : '🗑️ Delete'}
                    </button>
                  </>
                )}
              </>
            )}

            {showJoinButton && !task.assignedTo?.some(assignee => assignee._id === user.id) && (
              <button
                onClick={handleJoinTask}
                disabled={loading || (task.isSequential && !canStartTask)}
                className={`px-4 py-2 text-sm text-white rounded-xl transition-all duration-200 shadow-lg hover:shadow-xl flex items-center justify-center ${
                  (task.isSequential && !canStartTask) 
                    ? 'bg-gradient-to-r from-gray-400 to-gray-500 cursor-not-allowed' 
                    : 'bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700'
                }`}
                title={task.isSequential && !canStartTask ? 'Complete prerequisites first' : 'Join this task'}
              >
                {loading ? '⏳ Joining...' : task.isSequential && !canStartTask ? '🔒 Locked' : '🚀 Join Task'}
              </button>
            )}
          </div>
        </div>

        {/* Dependencies Section - Hide for members */}
        {showDependencies && task.isSequential && (prerequisiteStatus.length > 0 || dependentTasks.length > 0) && user.role !== 'member' && (
          <div className="mt-4 border-t border-gray-200 pt-4">
            <h4 className="text-sm font-semibold text-gray-900 mb-3">🔗 Task Dependencies</h4>
            
            {prerequisiteStatus.length > 0 && (
              <div className="mb-4">
                <h5 className="text-xs font-medium text-gray-700 mb-2">Prerequisites (Must complete first):</h5>
                <div className="space-y-2">
                  {prerequisiteStatus.map((prereq) => (
                    <div key={prereq._id} className="flex items-center justify-between p-3 bg-gradient-to-r from-gray-50 to-white rounded-xl border border-gray-200 shadow-sm">
                      <span className="text-sm text-gray-900 font-medium">{prereq.title}</span>
                      <span className={`text-xs px-2 py-1 rounded-full border ${
                        prereq.isCompleted ? 'bg-green-100 text-green-800 border-green-200' :
                        prereq.status === 'in-progress' ? 'bg-blue-100 text-blue-800 border-blue-200' :
                        'bg-gray-100 text-gray-800 border-gray-200'
                      }`}>
                        {prereq.isCompleted ? '✅ Done' : prereq.status === 'in-progress' ? `🔄 ${prereq.progress}%` : '❌ To Do'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            
            {dependentTasks.length > 0 && (
              <div>
                <h5 className="text-xs font-medium text-gray-700 mb-2">Dependent Tasks (Unlocked after this):</h5>
                <div className="space-y-2">
                  {dependentTasks.map((dependent) => (
                    <div key={dependent._id} className="flex items-center justify-between p-3 bg-gradient-to-r from-blue-50 to-white rounded-xl border border-blue-200 shadow-sm">
                      <span className="text-sm text-gray-900 font-medium">{dependent.title}</span>
                      <span className="text-xs text-blue-600 bg-blue-100 px-2 py-1 rounded-full border border-blue-200">
                        {status === 'completed' ? '🔓 Unlocked' : '🔒 Waiting'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Comments Section */}
        {showComments && canViewComments() && (
          <div className="mt-4 border-t border-gray-200 pt-4">
            <TaskComments taskId={task._id} onUpdate={onUpdate} />
          </div>
        )}
      </div>

      {/* Edit Task Modal */}
      {showEditModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-4xl max-h-screen overflow-y-auto border border-white/20">
            <TaskForm
              task={task}
              onSubmit={handleEditSubmit}
              onCancel={() => setShowEditModal(false)}
              teamMembers={teamMembers}
              allTasks={[]}
            />
          </div>
        </div>
      )}
    </>
  );
};

export default TaskCard;