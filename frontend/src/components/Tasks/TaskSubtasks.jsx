import React, { useState, useEffect } from 'react';
import { tasksAPI } from '../../services/api';
import { useAuth } from '../../context/AuthContext';

const TaskSubtasks = ({ taskId, onUpdate }) => {
  const { user } = useAuth();
  const [subtasks, setSubtasks] = useState([]);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(false);
  const [fetchingSubtasks, setFetchingSubtasks] = useState(true);
  const [error, setError] = useState('');
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');
  const [newSubtaskDescription, setNewSubtaskDescription] = useState('');
  const [editingSubtask, setEditingSubtask] = useState(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [useSubtasks, setUseSubtasks] = useState(false);

  useEffect(() => {
    fetchSubtasks();
  }, [taskId]);

  const fetchSubtasks = async () => {
    try {
      setFetchingSubtasks(true);
      const response = await tasksAPI.getSubtasks(taskId);
      setSubtasks(response.data.subtasks || []);
      setStats(response.data.stats);
      setUseSubtasks(response.data.useSubtasks);
    } catch (error) {
      console.error('Failed to fetch subtasks:', error);
      setError('Failed to load subtasks');
    } finally {
      setFetchingSubtasks(false);
    }
  };

  const handleAddSubtask = async (e) => {
    e.preventDefault();
    if (!newSubtaskTitle.trim()) return;

    try {
      setLoading(true);
      setError('');
      await tasksAPI.addSubtask(taskId, {
        title: newSubtaskTitle.trim(),
        description: newSubtaskDescription.trim()
      });
      setNewSubtaskTitle('');
      setNewSubtaskDescription('');
      await fetchSubtasks();
      if (onUpdate) onUpdate();
    } catch (error) {
      setError(error.response?.data?.error || 'Failed to add subtask');
    } finally {
      setLoading(false);
    }
  };

  const handleToggleSubtask = async (subtaskId) => {
    try {
      setLoading(true);
      setError('');
      await tasksAPI.toggleSubtask(taskId, subtaskId);
      await fetchSubtasks();
      if (onUpdate) onUpdate();
    } catch (error) {
      setError(error.response?.data?.error || 'Failed to toggle subtask');
    } finally {
      setLoading(false);
    }
  };

  const handleEditSubtask = async (subtaskId) => {
    if (!editTitle.trim()) return;

    try {
      setLoading(true);
      setError('');
      await tasksAPI.updateSubtask(taskId, subtaskId, {
        title: editTitle.trim(),
        description: editDescription.trim()
      });
      setEditingSubtask(null);
      setEditTitle('');
      setEditDescription('');
      await fetchSubtasks();
    } catch (error) {
      setError(error.response?.data?.error || 'Failed to update subtask');
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteSubtask = async (subtaskId) => {
    if (!window.confirm('Are you sure you want to delete this subtask?')) return;

    try {
      setLoading(true);
      setError('');
      await tasksAPI.deleteSubtask(taskId, subtaskId);
      await fetchSubtasks();
      if (onUpdate) onUpdate();
    } catch (error) {
      setError(error.response?.data?.error || 'Failed to delete subtask');
    } finally {
      setLoading(false);
    }
  };

  const startEditing = (subtask) => {
    setEditingSubtask(subtask._id);
    setEditTitle(subtask.title);
    setEditDescription(subtask.description || '');
  };

  const cancelEditing = () => {
    setEditingSubtask(null);
    setEditTitle('');
    setEditDescription('');
  };

  const formatDate = (date) => {
    return new Date(date).toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  if (!useSubtasks) {
    return null;
  }

  if (fetchingSubtasks) {
    return (
      <div className="mt-4 p-4 border-t border-gray-200">
        <div className="flex justify-center items-center h-20">
          <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-indigo-600"></div>
        </div>
      </div>
    );
  }

  return (
    <div className="mt-4 p-4 border-t border-gray-200">
      <div className="flex items-center justify-between mb-4">
        <h4 className="text-lg font-medium text-gray-900 flex items-center">
          <svg className="h-5 w-5 mr-2 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
          </svg>
          Subtasks
        </h4>
        
        {stats && (
          <div className="flex items-center space-x-2">
            <span className="text-sm text-gray-600">
              {stats.completed}/{stats.total} completed
            </span>
            <div className="w-32 bg-gray-200 rounded-full h-2">
              <div
                className="bg-indigo-600 h-2 rounded-full transition-all duration-300"
                style={{ width: `${stats.completionRate}%` }}
              />
            </div>
            <span className="text-sm font-medium text-indigo-600">
              {stats.completionRate}%
            </span>
          </div>
        )}
      </div>
      
      {error && (
        <div className="mb-4 bg-red-50 border border-red-200 rounded-md p-3">
          <p className="text-sm text-red-800">{error}</p>
          <button 
            onClick={() => setError('')}
            className="mt-1 text-xs text-red-600 hover:text-red-800"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Add Subtask Form - Only for managers/admins */}
      {(user.role === 'admin' || user.role === 'manager') && (
        <form onSubmit={handleAddSubtask} className="mb-6 bg-gray-50 p-4 rounded-lg border border-gray-200">
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Add New Subtask
          </label>
          <input
            type="text"
            value={newSubtaskTitle}
            onChange={(e) => setNewSubtaskTitle(e.target.value)}
            placeholder="Subtask title"
            className="mb-2 block w-full border-gray-300 rounded-md shadow-sm focus:ring-indigo-500 focus:border-indigo-500"
            disabled={loading}
          />
          <textarea
            value={newSubtaskDescription}
            onChange={(e) => setNewSubtaskDescription(e.target.value)}
            placeholder="Subtask description (optional)"
            rows={2}
            className="mb-3 block w-full border-gray-300 rounded-md shadow-sm focus:ring-indigo-500 focus:border-indigo-500"
            disabled={loading}
          />
          <button
            type="submit"
            disabled={loading || !newSubtaskTitle.trim()}
            className="w-full px-4 py-2 text-sm font-medium text-white bg-indigo-600 rounded-md hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? 'Adding...' : '+ Add Subtask'}
          </button>
        </form>
      )}

      {/* Subtasks List */}
      <div className="space-y-3">
        {subtasks.length === 0 ? (
          <div className="text-center py-8 bg-gray-50 rounded-lg border border-gray-200">
            <svg className="mx-auto h-12 w-12 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
            </svg>
            <p className="mt-2 text-gray-500">No subtasks yet. Add subtasks to track progress automatically!</p>
          </div>
        ) : (
          subtasks.map((subtask, index) => (
            <div
              key={subtask._id}
              className={`p-4 rounded-lg border-2 transition-all duration-200 ${
                subtask.isCompleted
                  ? 'bg-green-50 border-green-200'
                  : 'bg-white border-gray-200 hover:border-indigo-300'
              }`}
            >
              {editingSubtask === subtask._id ? (
                <div className="space-y-2">
                  <input
                    type="text"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="block w-full border-gray-300 rounded-md shadow-sm focus:ring-indigo-500 focus:border-indigo-500"
                    disabled={loading}
                  />
                  <textarea
                    value={editDescription}
                    onChange={(e) => setEditDescription(e.target.value)}
                    rows={2}
                    className="block w-full border-gray-300 rounded-md shadow-sm focus:ring-indigo-500 focus:border-indigo-500"
                    disabled={loading}
                  />
                  <div className="flex space-x-2">
                    <button
                      onClick={cancelEditing}
                      disabled={loading}
                      className="px-3 py-1 text-sm font-medium text-gray-700 bg-gray-100 rounded hover:bg-gray-200 disabled:opacity-50"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={() => handleEditSubtask(subtask._id)}
                      disabled={loading || !editTitle.trim()}
                      className="px-3 py-1 text-sm font-medium text-white bg-indigo-600 rounded hover:bg-indigo-700 disabled:opacity-50"
                    >
                      {loading ? 'Saving...' : 'Save'}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-start space-x-3">
                  <button
                    onClick={() => handleToggleSubtask(subtask._id)}
                    disabled={loading}
                    className="flex-shrink-0 mt-1"
                  >
                    <div className={`h-5 w-5 rounded border-2 flex items-center justify-center transition-all ${
                      subtask.isCompleted
                        ? 'bg-green-500 border-green-500'
                        : 'border-gray-300 hover:border-indigo-500'
                    }`}>
                      {subtask.isCompleted && (
                        <svg className="h-4 w-4 text-white" fill="currentColor" viewBox="0 0 20 20">
                          <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                        </svg>
                      )}
                    </div>
                  </button>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center space-x-2">
                        <span className="text-xs text-gray-500">#{index + 1}</span>
                        <p className={`text-sm font-medium ${
                          subtask.isCompleted ? 'text-green-800 line-through' : 'text-gray-900'
                        }`}>
                          {subtask.title}
                        </p>
                      </div>
                      
                      {(user.role === 'admin' || user.role === 'manager') && (
                        <div className="flex items-center space-x-2">
                          <button
                            onClick={() => startEditing(subtask)}
                            disabled={loading}
                            className="text-xs text-blue-600 hover:text-blue-800 disabled:opacity-50"
                          >
                            Edit
                          </button>
                          <button
                            onClick={() => handleDeleteSubtask(subtask._id)}
                            disabled={loading}
                            className="text-xs text-red-600 hover:text-red-800 disabled:opacity-50"
                          >
                            Delete
                          </button>
                        </div>
                      )}
                    </div>

                    {subtask.description && (
                      <p className={`text-sm mt-1 ${
                        subtask.isCompleted ? 'text-green-700' : 'text-gray-600'
                      }`}>
                        {subtask.description}
                      </p>
                    )}

                    {subtask.isCompleted && subtask.completedAt && (
                      <p className="text-xs text-green-600 mt-2">
                        ✓ Completed on {formatDate(subtask.completedAt)}
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
};

export default TaskSubtasks;