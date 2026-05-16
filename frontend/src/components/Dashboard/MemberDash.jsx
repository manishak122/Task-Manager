import React, { useState, useEffect } from 'react';
import { tasksAPI } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import TaskCard from '../Tasks/TaskCard';

const MemberDash = () => {
  const { user } = useAuth();
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('assigned');
  const [joinCode, setJoinCode] = useState('');
  const [showJoinTask, setShowJoinTask] = useState(false);
  const [error, setError] = useState('');
  const [joiningTask, setJoiningTask] = useState(false);
  const [filters, setFilters] = useState({
    status: '',
    priority: '',
    search: '',
    dueDateFrom: '',
    dueDateTo: '',
    overdue: false
  });

  useEffect(() => {
    fetchTasks();
  }, [filters]);

  // Auto-refresh tasks every 10 seconds to catch newly assigned tasks
  useEffect(() => {
    const interval = setInterval(() => {
      fetchTasks();
    }, 10000); // 10 seconds
    
    return () => clearInterval(interval);
  }, [filters]);

  const fetchTasks = async () => {
    try {
      setLoading(true);
      setError('');
      
      const params = {
        limit: 100,
        ...filters,
        overdue: filters.overdue ? 'true' : undefined
      };
      
      // Clean up empty values
      Object.keys(params).forEach(key => {
        if (params[key] === '' || params[key] === undefined || params[key] === false) {
          delete params[key];
        }
      });

      const response = await tasksAPI.getTasks(params);
      setTasks(response.data.tasks || []);
    } catch (error) {
      console.error('Failed to fetch tasks:', error);
      setError('Failed to fetch tasks. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleJoinTask = async (e) => {
    e.preventDefault();
    
    const trimmedCode = joinCode.trim().toUpperCase();
    
    // Validation
    if (!trimmedCode) {
      setError('❌ Please enter an invite code');
      return;
    }
    
    if (trimmedCode.length !== 8) {
      setError('❌ Invite code must be exactly 8 characters long');
      return;
    }
    
    try {
      setJoiningTask(true);
      setError('');
      
      console.log('🔍 [MEMBER DASH] Joining task with code:', trimmedCode);
      
      // Make API call
      const response = await tasksAPI.joinTask(trimmedCode);
      
      console.log('✅ [MEMBER DASH] Join task response:', response);
      
      // Success!
      setJoinCode('');
      setShowJoinTask(false);
      
      // Show success message
      setError('🎉 Successfully joined task! The task has been added to your assigned tasks.');
      
      // Refresh tasks list
      await fetchTasks();
      
      // Switch to assigned tab to show the new task
      setActiveTab('assigned');
      
      // Clear success message after 5 seconds
      setTimeout(() => {
        setError('');
      }, 5000);
      
    } catch (error) {
      console.error('❌ [MEMBER DASH] Join task error:', error);
      
      // Extract error message
      let errorMessage = 'Failed to join task. ';
      
      if (error.message) {
        errorMessage += error.message;
      } else {
        errorMessage += 'Please check the invite code and try again.';
      }
      
      setError(errorMessage);
      
      // Don't close modal on error so user can retry
    } finally {
      setJoiningTask(false);
    }
  };

  const handleTaskUpdate = () => {
    fetchTasks();
  };

  const handleFilterChange = (key, value) => {
    setFilters(prev => ({
      ...prev,
      [key]: value
    }));
  };

  const clearFilters = () => {
    setFilters({
      status: '',
      priority: '',
      search: '',
      dueDateFrom: '',
      dueDateTo: '',
      overdue: false
    });
  };

  // FIXED: Overdue only after due date has completely passed (next day)
  const isOverdue = (dueDate, status) => {
    if (status === 'completed') return false;
    
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const taskDueDate = new Date(dueDate);
    taskDueDate.setHours(0, 0, 0, 0);
    
    // Only overdue if due date is STRICTLY before today
    return taskDueDate < today;
  };

  // Filter tasks based on tab
  const assignedTasks = tasks.filter(task => 
    task.assignedTo.some(assignee => assignee._id === user.id)
  );
  
  const availableTasks = tasks.filter(task => 
    !task.assignedTo.some(assignee => assignee._id === user.id) &&
    task.managerId && task.managerId._id === user.managerId
  );

  const currentTasks = activeTab === 'assigned' ? assignedTasks : availableTasks;

  // FIXED: Calculate statistics with proper overdue calculation
  const stats = {
    assigned: assignedTasks.length,
    completed: assignedTasks.filter(t => t.status === 'completed').length,
    inProgress: assignedTasks.filter(t => t.status === 'in-progress').length,
    overdue: assignedTasks.filter(t => isOverdue(t.dueDate, t.status)).length
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-gray-50 to-blue-50 flex items-center justify-center">
        <div className="animate-spin rounded-full h-16 w-16 border-b-2 border-indigo-600"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 to-blue-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header Section */}
        <div className="mb-8">
          <div className="bg-white rounded-3xl shadow-lg p-8 border border-gray-100">
            <h1 className="text-4xl font-bold bg-gradient-to-r from-gray-800 to-gray-600 bg-clip-text text-transparent mb-2">
              Member Dashboard
            </h1>
            <p className="text-gray-600 text-lg">View and manage your assigned tasks</p>
          </div>
        </div>

        {error && (
          <div className={`mb-6 border-l-4 rounded-2xl p-6 shadow-lg ${
            error.includes('🎉') 
              ? 'bg-green-50 border-green-500' 
              : 'bg-red-50 border-red-500'
          }`}>
            <div className="flex items-start">
              <svg className={`h-6 w-6 mr-3 flex-shrink-0 ${
                error.includes('🎉') ? 'text-green-500' : 'text-red-500'
              }`} viewBox="0 0 20 20" fill="currentColor">
                {error.includes('🎉') ? (
                  <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                ) : (
                  <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
                )}
              </svg>
              <div className="flex-1">
                <p className={`font-medium ${
                  error.includes('🎉') ? 'text-green-800' : 'text-red-800'
                }`}>{error}</p>
                <button 
                  onClick={() => setError('')}
                  className={`mt-2 text-xs hover:underline ${
                    error.includes('🎉') ? 'text-green-600' : 'text-red-600'
                  }`}
                >
                  Dismiss
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Stats Cards */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8">
          <div className="bg-white rounded-2xl shadow-lg p-6 border border-gray-100 hover:shadow-xl transition-all duration-300">
            <div className="flex items-center">
              <div className="p-4 rounded-2xl bg-gradient-to-br from-blue-500 to-blue-600">
                <svg className="h-6 w-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v10a2 2 0 002 2h8a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                </svg>
              </div>
              <div className="ml-4">
                <p className="text-2xl font-bold text-gray-900">{stats.assigned}</p>
                <p className="text-gray-600">Assigned Tasks</p>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl shadow-lg p-6 border border-gray-100 hover:shadow-xl transition-all duration-300">
            <div className="flex items-center">
              <div className="p-4 rounded-2xl bg-gradient-to-br from-green-500 to-green-600">
                <svg className="h-6 w-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <div className="ml-4">
                <p className="text-2xl font-bold text-gray-900">{stats.completed}</p>
                <p className="text-gray-600">Completed</p>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl shadow-lg p-6 border border-gray-100 hover:shadow-xl transition-all duration-300">
            <div className="flex items-center">
              <div className="p-4 rounded-2xl bg-gradient-to-br from-yellow-500 to-yellow-600">
                <svg className="h-6 w-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <div className="ml-4">
                <p className="text-2xl font-bold text-gray-900">{stats.inProgress}</p>
                <p className="text-gray-600">In Progress</p>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl shadow-lg p-6 border border-gray-100 hover:shadow-xl transition-all duration-300">
            <div className="flex items-center">
              <div className="p-4 rounded-2xl bg-gradient-to-br from-red-500 to-red-600">
                <svg className="h-6 w-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.864-.833-2.634 0L4.268 16.5c-.77.833.192 2.5 1.732 2.5z" />
                </svg>
              </div>
              <div className="ml-4">
                <p className="text-2xl font-bold text-gray-900">{stats.overdue}</p>
                <p className="text-gray-600">Overdue</p>
              </div>
            </div>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="bg-white rounded-2xl shadow-lg p-2 mb-6 border border-gray-100">
          <nav className="flex space-x-2">
            {['assigned', 'available'].map((tab) => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`flex-1 py-3 px-6 rounded-xl font-medium text-sm capitalize transition-all duration-200 ${
                  activeTab === tab
                    ? 'bg-gradient-to-r from-indigo-500 to-purple-600 text-white shadow-lg'
                    : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50'
                }`}
              >
                {tab} Tasks ({tab === 'assigned' ? assignedTasks.length : availableTasks.length})
              </button>
            ))}
          </nav>
        </div>

        {/* Enhanced Search and Filters */}
        <div className="mb-6 space-y-4">
          <div className="flex justify-between items-center">
            <button
              onClick={() => {
                setShowJoinTask(true);
                setError(''); // Clear any previous errors
              }}
              className="bg-gradient-to-r from-indigo-600 to-purple-600 text-white px-6 py-3 rounded-xl hover:from-indigo-700 hover:to-purple-700 transition-all duration-200 shadow-lg flex items-center font-medium"
            >
              <svg className="h-5 w-5 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
              </svg>
              Join Task with Code
            </button>
            
            <button
              onClick={clearFilters}
              className="text-gray-500 hover:text-gray-700 transition-colors duration-200 text-sm font-medium"
            >
              Clear Filters
            </button>
          </div>

          {/* Filter Panel */}
          <div className="bg-white rounded-2xl shadow-lg p-6 border border-gray-100">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Search</label>
                <input
                  type="text"
                  placeholder="Search tasks..."
                  value={filters.search}
                  onChange={(e) => handleFilterChange('search', e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all duration-200 outline-none text-sm"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Status</label>
                <select
                  value={filters.status}
                  onChange={(e) => handleFilterChange('status', e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all duration-200 outline-none text-sm"
                >
                  <option value="">All Status</option>
                  <option value="todo">To Do</option>
                  <option value="in-progress">In Progress</option>
                  <option value="completed">Completed</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Priority</label>
                <select
                  value={filters.priority}
                  onChange={(e) => handleFilterChange('priority', e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all duration-200 outline-none text-sm"
                >
                  <option value="">All Priority</option>
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Due Date From</label>
                <input
                  type="date"
                  value={filters.dueDateFrom}
                  onChange={(e) => handleFilterChange('dueDateFrom', e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all duration-200 outline-none text-sm"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Due Date To</label>
                <input
                  type="date"
                  value={filters.dueDateTo}
                  onChange={(e) => handleFilterChange('dueDateTo', e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all duration-200 outline-none text-sm"
                />
              </div>

              <div className="flex items-end">
                <label className="flex items-center">
                  <input
                    type="checkbox"
                    checked={filters.overdue}
                    onChange={(e) => handleFilterChange('overdue', e.target.checked)}
                    className="rounded border-gray-300 text-indigo-600 shadow-sm focus:border-indigo-300 focus:ring focus:ring-indigo-200 focus:ring-opacity-50"
                  />
                  <span className="ml-2 text-sm text-gray-700">Overdue Only</span>
                </label>
              </div>
            </div>
          </div>
        </div>

        {/* Tasks List */}
        <div className="space-y-4">
          {currentTasks.length === 0 ? (
            <div className="text-center bg-white rounded-2xl shadow-lg p-12 border border-gray-100">
              <svg className="mx-auto h-16 w-16 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v10a2 2 0 002 2h8a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
              </svg>
              <h3 className="mt-4 text-lg font-medium text-gray-900">No tasks found</h3>
              <p className="mt-2 text-gray-500">
                {activeTab === 'assigned' 
                  ? "You haven't been assigned any tasks yet or no tasks match your filters."
                  : "No available tasks to join or no tasks match your filters."
                }
              </p>
            </div>
          ) : (
            currentTasks.map((task) => (
              <TaskCard
                key={task._id}
                task={task}
                onUpdate={handleTaskUpdate}
                showActions={activeTab === 'assigned'}
                showJoinButton={activeTab === 'available'}
              />
            ))
          )}
        </div>

        {/* Join Task Modal - COMPLETE FIXED VERSION */}
        {showJoinTask && (
          <div className="fixed inset-0 bg-black bg-opacity-50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md">
              <div className="p-6 border-b border-gray-200">
                <div className="flex items-center justify-between">
                  <h3 className="text-xl font-bold text-gray-900">Join Task with Invite Code</h3>
                  <button
                    onClick={() => {
                      setShowJoinTask(false);
                      setJoinCode('');
                      setError('');
                    }}
                    className="text-gray-400 hover:text-gray-600 transition-colors"
                  >
                    <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>
              </div>
              <form onSubmit={handleJoinTask} className="p-6 space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Invite Code <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={joinCode}
                    onChange={(e) => {
                      const value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
                      setJoinCode(value);
                      setError(''); // Clear error when typing
                    }}
                    className="w-full px-4 py-3 bg-white border-2 border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 transition-all duration-200 outline-none font-mono text-lg tracking-widest text-center uppercase"
                    placeholder="ABC123XY"
                    maxLength={8}
                    autoFocus
                    disabled={joiningTask}
                  />
                  <div className="mt-3 space-y-2">
                    <div className="flex items-start text-xs text-gray-600">
                      <svg className="h-4 w-4 mr-2 flex-shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                      <span>Ask your manager for the 8-character task invite code</span>
                    </div>
                    <div className="flex items-start text-xs text-gray-600">
                      <svg className="h-4 w-4 mr-2 flex-shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                      <span>Example format: ABC123XY (letters and numbers only)</span>
                    </div>
                    {joinCode.length > 0 && joinCode.length < 8 && (
                      <div className="flex items-start text-xs text-orange-600 bg-orange-50 p-2 rounded-lg">
                        <svg className="h-4 w-4 mr-2 flex-shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L3.732 16.5c-.77.833.192 2.5 1.732 2.5z" />
                        </svg>
                        <span>{joinCode.length}/8 characters - {8 - joinCode.length} more needed</span>
                      </div>
                    )}
                    {joinCode.length === 8 && (
                      <div className="flex items-start text-xs text-green-600 bg-green-50 p-2 rounded-lg">
                        <svg className="h-4 w-4 mr-2 flex-shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                        <span>Code format looks good! Ready to join.</span>
                      </div>
                    )}
                  </div>
                </div>
                <div className="flex justify-end space-x-3 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowJoinTask(false);
                      setJoinCode('');
                      setError('');
                    }}
                    disabled={joiningTask}
                    className="px-6 py-3 text-sm font-medium text-gray-700 bg-gray-100 rounded-xl hover:bg-gray-200 transition-colors duration-200 disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={joinCode.trim().length !== 8 || joiningTask}
                    className="px-6 py-3 text-sm font-medium text-white bg-gradient-to-r from-indigo-600 to-purple-600 rounded-xl hover:from-indigo-700 hover:to-purple-700 transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed flex items-center shadow-lg"
                  >
                    {joiningTask ? (
                      <>
                        <svg className="animate-spin -ml-1 mr-2 h-4 w-4 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                        </svg>
                        Joining Task...
                      </>
                    ) : (
                      <>
                        <svg className="h-4 w-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                        </svg>
                        Join Task
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default MemberDash;