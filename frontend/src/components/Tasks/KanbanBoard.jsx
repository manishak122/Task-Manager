import React, { useState, useEffect } from 'react';
import { tasksAPI } from '../../services/api';

const KanbanBoard = ({ tasks, onTaskUpdate, onTaskCreate }) => {
  const [columns, setColumns] = useState({
    todo: [],
    'in-progress': [],
    completed: []
  });
  const [draggedTask, setDraggedTask] = useState(null);

  useEffect(() => {
    // Group tasks by status
    const groupedTasks = {
      todo: tasks.filter(task => task.status === 'todo'),
      'in-progress': tasks.filter(task => task.status === 'in-progress'),
      completed: tasks.filter(task => task.status === 'completed')
    };
    setColumns(groupedTasks);
  }, [tasks]);

  const handleDragStart = (e, task) => {
    setDraggedTask(task);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  };

  const handleDrop = async (e, newStatus) => {
    e.preventDefault();
    if (!draggedTask || draggedTask.status === newStatus) {
      setDraggedTask(null);
      return;
    }

    try {
      const updatedProgress = newStatus === 'completed' ? 100 : 
                             newStatus === 'in-progress' ? Math.max(draggedTask.progress, 1) : 0;
      
      await tasksAPI.updateTask(draggedTask._id, { 
        status: newStatus,
        progress: updatedProgress
      });
      
      onTaskUpdate();
      setDraggedTask(null);
    } catch (error) {
      console.error('Failed to update task status:', error);
      setDraggedTask(null);
    }
  };

  const getStatusInfo = (status) => {
    switch (status) {
      case 'todo':
        return {
          title: 'To Do',
          bgColor: 'bg-gradient-to-br from-gray-50 to-gray-100',
          headerColor: 'bg-gradient-to-r from-gray-200 to-gray-300',
          textColor: 'text-gray-800',
          icon: '📝',
          countColor: 'bg-gray-800 text-white'
        };
      case 'in-progress':
        return {
          title: 'In Progress',
          bgColor: 'bg-gradient-to-br from-blue-50 to-blue-100',
          headerColor: 'bg-gradient-to-r from-blue-200 to-blue-300',
          textColor: 'text-blue-800',
          icon: '🔄',
          countColor: 'bg-blue-600 text-white'
        };
      case 'completed':
        return {
          title: 'Completed',
          bgColor: 'bg-gradient-to-br from-green-50 to-green-100',
          headerColor: 'bg-gradient-to-r from-green-200 to-green-300',
          textColor: 'text-green-800',
          icon: '✅',
          countColor: 'bg-green-600 text-white'
        };
      default:
        return {
          title: status,
          bgColor: 'bg-gradient-to-br from-gray-50 to-gray-100',
          headerColor: 'bg-gradient-to-r from-gray-200 to-gray-300',
          textColor: 'text-gray-800',
          icon: '📄',
          countColor: 'bg-gray-600 text-white'
        };
    }
  };

  const getPriorityColor = (priority) => {
    switch (priority) {
      case 'high':
        return 'border-l-red-500 bg-gradient-to-r from-red-50 to-white';
      case 'medium':
        return 'border-l-yellow-500 bg-gradient-to-r from-yellow-50 to-white';
      case 'low':
        return 'border-l-green-500 bg-gradient-to-r from-green-50 to-white';
      default:
        return 'border-l-gray-500 bg-gradient-to-r from-gray-50 to-white';
    }
  };

  const formatDate = (date) => {
    return new Date(date).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric'
    });
  };

  const isOverdue = (dueDate, status) => {
    return new Date(dueDate) < new Date() && status !== 'completed';
  };

  const TaskCard = ({ task }) => (
    <div
      draggable
      onDragStart={(e) => handleDragStart(e, task)}
      className={`p-4 mb-3 rounded-xl shadow-sm border-l-4 cursor-move hover:shadow-lg transition-all duration-300 transform hover:-translate-y-0.5 ${getPriorityColor(task.priority)}`}
    >
      <div className="flex justify-between items-start mb-3">
        <h4 className="font-semibold text-gray-900 text-sm line-clamp-2 flex-1 mr-2">{task.title}</h4>
        <span className={`text-xs px-2 py-1 rounded-full font-medium border ${
          task.priority === 'high' ? 'bg-red-100 text-red-800 border-red-200' :
          task.priority === 'medium' ? 'bg-yellow-100 text-yellow-800 border-yellow-200' :
          'bg-green-100 text-green-800 border-green-200'
        }`}>
          {task.priority}
        </span>
      </div>
      
      <p className="text-gray-600 text-xs mb-3 line-clamp-2">{task.description}</p>
      
      {/* Progress Bar */}
      {task.progress > 0 && (
        <div className="mb-3">
          <div className="flex justify-between text-xs text-gray-600 mb-1">
            <span>Progress</span>
            <span>{task.progress}%</span>
          </div>
          <div className="w-full bg-gray-200 rounded-full h-2 shadow-inner">
            <div
              className="bg-gradient-to-r from-indigo-500 to-purple-600 h-2 rounded-full transition-all duration-500 shadow-md"
              style={{ width: `${task.progress}%` }}
            ></div>
          </div>
        </div>
      )}

      <div className="flex items-center justify-between text-xs text-gray-500">
        <div className="flex items-center">
          <svg className="h-3 w-3 mr-1 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
          </svg>
          <span className={isOverdue(task.dueDate, task.status) ? 'text-red-600 font-medium' : ''}>
            {formatDate(task.dueDate)}
          </span>
        </div>
        
        {task.assignedTo.length > 0 && (
          <div className="flex -space-x-1">
            {task.assignedTo.slice(0, 3).map((user, index) => (
              <div
                key={user._id}
                className="h-6 w-6 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-full flex items-center justify-center border-2 border-white shadow-sm"
                title={user.name}
              >
                <span className="text-white text-xs font-medium">
                  {user.name?.charAt(0).toUpperCase()}
                </span>
              </div>
            ))}
            {task.assignedTo.length > 3 && (
              <div className="h-6 w-6 bg-gradient-to-br from-gray-400 to-gray-500 rounded-full flex items-center justify-center border-2 border-white shadow-sm">
                <span className="text-white text-xs font-medium">
                  +{task.assignedTo.length - 3}
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      {task.tags && task.tags.length > 0 && (
        <div className="flex flex-wrap gap-1 mt-3">
          {task.tags.slice(0, 2).map((tag, index) => (
            <span
              key={index}
              className="text-xs bg-gradient-to-r from-gray-100 to-gray-200 text-gray-700 px-2 py-0.5 rounded-full border border-gray-200"
            >
              {tag}
            </span>
          ))}
          {task.tags.length > 2 && (
            <span className="text-xs text-gray-500 bg-gray-100 px-2 py-0.5 rounded-full">
              +{task.tags.length - 2} more
            </span>
          )}
        </div>
      )}
    </div>
  );

  const Column = ({ status, tasks: columnTasks }) => {
    const statusInfo = getStatusInfo(status);

    return (
      <div
        className={`flex-1 min-h-screen ${statusInfo.bgColor} rounded-2xl border border-gray-200/60`}
        onDragOver={handleDragOver}
        onDrop={(e) => handleDrop(e, status)}
      >
        <div className={`${statusInfo.headerColor} p-4 rounded-t-2xl border-b border-gray-200/60`}>
          <div className="flex items-center justify-between">
            <div className="flex items-center">
              <span className="text-xl mr-3">{statusInfo.icon}</span>
              <h3 className={`font-bold ${statusInfo.textColor}`}>
                {statusInfo.title}
              </h3>
            </div>
            <span className={`text-sm font-bold px-3 py-1 rounded-full ${statusInfo.countColor} shadow-sm`}>
              {columnTasks.length}
            </span>
          </div>
        </div>
        
        <div className="p-4 space-y-3">
          {columnTasks.length === 0 ? (
            <div className="text-center py-12 text-gray-400">
              <div className="text-4xl mb-3 opacity-50">📭</div>
              <p className="text-sm font-medium">No tasks in {statusInfo.title.toLowerCase()}</p>
              <p className="text-xs mt-1">Drag tasks here to move them</p>
            </div>
          ) : (
            columnTasks.map(task => (
              <TaskCard key={task._id} task={task} />
            ))
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="h-full">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h2 className="text-3xl font-bold bg-gradient-to-r from-gray-800 to-gray-600 bg-clip-text text-transparent">Kanban Board</h2>
          <p className="text-gray-600 mt-1">Drag and drop tasks to update their status</p>
        </div>
        <button
          onClick={onTaskCreate}
          className="bg-gradient-to-r from-indigo-600 to-purple-600 text-white px-6 py-3 rounded-xl hover:from-indigo-700 hover:to-purple-700 transition-all duration-200 shadow-lg hover:shadow-xl flex items-center"
        >
          <svg className="h-5 w-5 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
          </svg>
          Add Task
        </button>
      </div>

      <div className="flex gap-6 overflow-x-auto pb-6">
        <Column status="todo" tasks={columns.todo} />
        <Column status="in-progress" tasks={columns['in-progress']} />
        <Column status="completed" tasks={columns.completed} />
      </div>

      {/* Drag indicator */}
      {draggedTask && (
        <div className="fixed top-4 right-4 bg-gradient-to-r from-indigo-600 to-purple-600 text-white px-4 py-3 rounded-xl shadow-2xl z-50 border border-white/20 backdrop-blur-sm">
          <div className="flex items-center">
            <svg className="h-5 w-5 mr-2 animate-pulse" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16V4m0 0L3 8m4-4l4 4m6 0v12m0 0l4-4m-4 4l-4-4" />
            </svg>
            Moving: {draggedTask.title}
          </div>
        </div>
      )}
    </div>
  );
};

export default KanbanBoard;