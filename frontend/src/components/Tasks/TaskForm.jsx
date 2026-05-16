import React, { useState, useEffect } from 'react';
import { tasksAPI } from '../../services/api';

const TaskForm = ({ task = null, onSubmit, onCancel, teamMembers = [], allTasks = [] }) => {
  const [formData, setFormData] = useState({
    title: '',
    description: '',
    priority: 'medium',
    dueDate: '',
    assignedTo: [],
    isSequential: false,
    prerequisiteTasks: [],
    estimatedHours: 0,
    tags: '',
    sequentialOrder: 1,
    subtasks: []
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [availablePrerequisites, setAvailablePrerequisites] = useState([]);
  const [newSubtask, setNewSubtask] = useState({
    title: '',
    description: '',
    assignedTo: '',
    priority: 'medium',
    dueDate: '',
    estimatedHours: 0
  });
  const [showSubtaskForm, setShowSubtaskForm] = useState(false);
  const [workloadChecks, setWorkloadChecks] = useState({});
  const [attachmentFile, setAttachmentFile] = useState(null);
  const [completeOnUpload, setCompleteOnUpload] = useState(false);

  // FIXED: Properly initialize form data when editing
  useEffect(() => {
    if (task) {
      console.log('Editing task:', task);
      setFormData({
        title: task.title || '',
        description: task.description || '',
        priority: task.priority || 'medium',
        dueDate: task.dueDate ? new Date(task.dueDate).toISOString().split('T')[0] : '',
        assignedTo: task.assignedTo?.map(user => user._id) || [],
        isSequential: task.isSequential || false,
        prerequisiteTasks: task.prerequisiteTasks?.map(t => t._id || t) || [],
        estimatedHours: task.estimatedHours || 0,
        tags: task.tags?.join(', ') || '',
        sequentialOrder: task.sequentialOrder || 1,
        subtasks: task.subtasks || []
      });
    } else {
      // Reset for new task
      setFormData({
        title: '',
        description: '',
        priority: 'medium',
        dueDate: '',
        assignedTo: [],
        isSequential: false,
        prerequisiteTasks: [],
        estimatedHours: 0,
        tags: '',
        sequentialOrder: 1,
        subtasks: []
      });
    }
  }, [task]);

  useEffect(() => {
    if (task) {
      setAvailablePrerequisites(
        allTasks.filter(t => t._id !== task._id && !t.prerequisiteTasks?.includes(task._id))
      );
    } else {
      setAvailablePrerequisites(allTasks);
    }
  }, [task, allTasks]);

  useEffect(() => {
    const checkWorkloads = async () => {
      const checks = {};
      for (const member of teamMembers) {
        try {
          const memberId = member._id || member.id;
          const response = await tasksAPI.getMemberWorkload(memberId);
          checks[memberId] = response.data.workload;
        } catch (error) {
          console.error(`Error checking workload for ${member.name}:`, error);
          checks[member._id || member.id] = { canAssign: true, message: 'Unable to check workload' };
        }
      }
      setWorkloadChecks(checks);
    };

    if (teamMembers.length > 0) {
      checkWorkloads();
    }
  }, [teamMembers]);

  const getTodayDate = () => {
    const today = new Date();
    return today.toISOString().split('T')[0];
  };

  const validateDueDate = (date) => {
    const selectedDate = new Date(date);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    
    if (selectedDate < today) {
      return 'Due date cannot be in the past. Please select today or a future date';
    }
    return '';
  };

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    
    if (name === 'dueDate') {
      const dateError = validateDueDate(value);
      if (dateError) {
        setError(dateError);
      } else {
        setError('');
      }
    }

    setFormData(prev => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value
    }));
  };

  const handleSubtaskChange = (e) => {
    const { name, value } = e.target;
    setNewSubtask(prev => ({
      ...prev,
      [name]: value
    }));
  };

  const handleAttachmentChange = (e) => {
    const file = e.target.files?.[0] || null;
    setAttachmentFile(file);
  };

  const handleAddSubtask = async (e) => {
    e.preventDefault();
    
    if (!newSubtask.title.trim() || !newSubtask.description.trim() || !newSubtask.assignedTo) {
      setError('Subtask title, description, and assignee are required');
      return;
    }

    const workload = workloadChecks[newSubtask.assignedTo];
    if (workload && !workload.canAssign) {
      setError(`Work Overload: ${workload.message}`);
      return;
    }

    const subtask = {
      ...newSubtask,
      title: newSubtask.title.trim(),
      description: newSubtask.description.trim(),
      estimatedHours: parseFloat(newSubtask.estimatedHours) || 0
    };

    setFormData(prev => ({
      ...prev,
      subtasks: [...prev.subtasks, subtask]
    }));

    setNewSubtask({
      title: '',
      description: '',
      assignedTo: '',
      priority: 'medium',
      dueDate: '',
      estimatedHours: 0
    });
    setShowSubtaskForm(false);
    setError('');
  };

  const handleRemoveSubtask = (index) => {
    setFormData(prev => ({
      ...prev,
      subtasks: prev.subtasks.filter((_, i) => i !== index)
    }));
  };

  const handleAssigneeChange = (userId) => {
    setFormData(prev => ({
      ...prev,
      assignedTo: prev.assignedTo.includes(userId)
        ? prev.assignedTo.filter(id => id !== userId)
        : [...prev.assignedTo, userId]
    }));
  };

  const handlePrerequisiteChange = (taskId) => {
    setFormData(prev => ({
      ...prev,
      prerequisiteTasks: prev.prerequisiteTasks.includes(taskId)
        ? prev.prerequisiteTasks.filter(id => id !== taskId)
        : [...prev.prerequisiteTasks, taskId]
    }));
  };

  // FIXED: Working submit function
  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      // Basic validation
      if (!formData.title.trim() || !formData.description.trim() || !formData.dueDate) {
        setError('Title, description, and due date are required');
        setLoading(false);
        return;
      }

      // Prepare the data to send
      const taskData = {
        title: formData.title.trim(),
        description: formData.description.trim(),
        priority: formData.priority,
        dueDate: formData.dueDate,
        assignedTo: formData.assignedTo,
        isSequential: formData.isSequential,
        prerequisiteTasks: formData.prerequisiteTasks,
        estimatedHours: parseFloat(formData.estimatedHours) || 0,
        tags: formData.tags.split(',').map(tag => tag.trim()).filter(tag => tag),
        sequentialOrder: formData.isSequential ? parseInt(formData.sequentialOrder) : 0,
        subtasks: formData.subtasks.map(subtask => ({
          ...subtask,
          dueDate: subtask.dueDate || undefined,
          estimatedHours: parseFloat(subtask.estimatedHours) || 0
        }))
      };

      console.log('Sending task data:', taskData);

      let createdTask = null;
      if (task) {
        // Editing existing task
        await tasksAPI.updateTask(task._id, taskData);
        createdTask = task;
      } else {
        // Creating new task
        const res = await tasksAPI.createTask(taskData);
        createdTask = res.data?.task || res.data?.task || null;
      }

      // Handle attachment upload if provided
      if (attachmentFile && createdTask && (createdTask._id || createdTask.id)) {
        const taskId = createdTask._id || createdTask.id;
        try {
          await tasksAPI.uploadFile(taskId, attachmentFile, completeOnUpload);
        } catch (err) {
          console.error('Attachment upload failed:', err);
        }
      }

      // Success - close modal and refresh
      if (onSubmit) onSubmit();
      
    } catch (error) {
      console.error('Save error:', error);
      setError(error.response?.data?.error || error.message || 'Failed to save task');
    } finally {
      setLoading(false);
    }
  };

  const getWorkloadStatus = (memberId) => {
    const workload = workloadChecks[memberId];
    if (!workload) return { color: 'text-gray-500', text: 'Checking...' };
    
    if (workload.canAssign) {
      return { 
        color: 'text-green-600', 
        text: `${workload.totalTasks}/10 tasks` 
      };
    } else {
      return { 
        color: 'text-red-600 font-medium', 
        text: `OVERLOAD: ${workload.totalTasks}/10 tasks` 
      };
    }
  };

  return (
    <div className="max-w-4xl mx-auto p-6">
      <h2 className="text-3xl font-bold bg-gradient-to-r from-gray-800 to-gray-600 bg-clip-text text-transparent mb-6">
        {task ? 'Edit Task' : 'Create New Task'}
      </h2>

      {error && (
        <div className="mb-6 bg-gradient-to-r from-red-50 to-orange-50 border-l-4 border-red-500 rounded-xl p-4 shadow-sm">
          <div className="flex">
            <div className="flex-shrink-0">
              <svg className="h-5 w-5 text-red-500" viewBox="0 0 20 20" fill="currentColor">
                <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
              </svg>
            </div>
            <div className="ml-3">
              <p className="text-sm font-medium text-red-800">{error}</p>
            </div>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {/* Left Column - Basic Info */}
          <div className="space-y-6">
            {/* Title */}
            <div>
              <label htmlFor="title" className="block text-sm font-semibold text-gray-700 mb-2">
                Task Title *
              </label>
              <input
                type="text"
                id="title"
                name="title"
                required
                value={formData.title}
                onChange={handleChange}
                className="w-full px-4 py-3 bg-white border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all duration-200 outline-none shadow-sm"
                placeholder="Enter task title"
              />
            </div>

            {/* Description */}
            <div>
              <label htmlFor="description" className="block text-sm font-semibold text-gray-700 mb-2">
                Description *
              </label>
              <textarea
                id="description"
                name="description"
                required
                rows={4}
                value={formData.description}
                onChange={handleChange}
                className="w-full px-4 py-3 bg-white border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all duration-200 outline-none shadow-sm"
                placeholder="Describe the task in detail"
              />
            </div>

            {/* Priority and Due Date */}
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label htmlFor="priority" className="block text-sm font-semibold text-gray-700 mb-2">
                  Priority
                </label>
                <select
                  id="priority"
                  name="priority"
                  value={formData.priority}
                  onChange={handleChange}
                  className="w-full px-4 py-3 bg-white border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all duration-200 outline-none shadow-sm"
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
              </div>

              <div>
                <label htmlFor="dueDate" className="block text-sm font-semibold text-gray-700 mb-2">
                  Due Date *
                </label>
                <input
                  type="date"
                  id="dueDate"
                  name="dueDate"
                  required
                  min={getTodayDate()}
                  value={formData.dueDate}
                  onChange={handleChange}
                  className="w-full px-4 py-3 bg-white border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all duration-200 outline-none shadow-sm"
                />
                <p className="mt-2 text-xs text-gray-500 bg-gray-50 p-2 rounded-lg">
                  Due date must be today or in the future
                </p>
              </div>
            </div>

            {/* Estimated Hours */}
            <div>
              <label htmlFor="estimatedHours" className="block text-sm font-semibold text-gray-700 mb-2">
                Estimated Hours
              </label>
              <input
                type="number"
                id="estimatedHours"
                name="estimatedHours"
                min="0"
                step="0.5"
                value={formData.estimatedHours}
                onChange={handleChange}
                className="w-full px-4 py-3 bg-white border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all duration-200 outline-none shadow-sm"
                placeholder="0"
              />
            </div>
              
              <div>
                <label htmlFor="attachment" className="block text-sm font-semibold text-gray-700 mb-2">Attach File</label>
                <input
                  type="file"
                  id="attachment"
                  name="attachment"
                  onChange={handleAttachmentChange}
                  className="w-full"
                />
                <label className="inline-flex items-center mt-2">
                  <input type="checkbox" checked={completeOnUpload} onChange={(e) => setCompleteOnUpload(e.target.checked)} className="mr-2" />
                  <span className="text-xs text-gray-600">Mark task completed when file uploaded</span>
                </label>
              </div>

            {/* Tags */}
            <div>
              <label htmlFor="tags" className="block text-sm font-semibold text-gray-700 mb-2">
                Tags
              </label>
              <input
                type="text"
                id="tags"
                name="tags"
                value={formData.tags}
                onChange={handleChange}
                className="w-full px-4 py-3 bg-white border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all duration-200 outline-none shadow-sm"
                placeholder="Enter tags separated by commas"
              />
              <p className="mt-2 text-xs text-gray-500 bg-gray-50 p-2 rounded-lg">Separate tags with commas (e.g., frontend, urgent, design)</p>
            </div>
          </div>

          {/* Right Column - Advanced Settings */}
          <div className="space-y-6">
            {/* Subtasks Section */}
            <div className="border border-gray-200 rounded-2xl p-6 bg-gradient-to-br from-gray-50 to-white shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-bold text-gray-900">Subtasks</h3>
                <button
                  type="button"
                  onClick={() => setShowSubtaskForm(true)}
                  className="bg-gradient-to-r from-indigo-600 to-purple-600 text-white px-4 py-2 rounded-xl hover:from-indigo-700 hover:to-purple-700 transition-all duration-200 shadow-lg hover:shadow-xl flex items-center"
                >
                  <svg className="h-4 w-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
                  </svg>
                  Add Subtask
                </button>
              </div>

              {/* Subtask Form */}
              {showSubtaskForm && (
                <div className="mb-4 p-4 bg-gradient-to-r from-blue-50 to-indigo-50 rounded-xl border border-blue-200 shadow-sm">
                  <h4 className="text-md font-bold text-gray-900 mb-3">Add New Subtask</h4>
                  
                  <div className="space-y-3">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Title *</label>
                      <input
                        type="text"
                        name="title"
                        value={newSubtask.title}
                        onChange={handleSubtaskChange}
                        className="w-full px-3 py-2 bg-white border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all duration-200 outline-none text-sm shadow-sm"
                        placeholder="Subtask title"
                      />
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Description *</label>
                      <textarea
                        name="description"
                        rows={2}
                        value={newSubtask.description}
                        onChange={handleSubtaskChange}
                        className="w-full px-3 py-2 bg-white border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all duration-200 outline-none text-sm shadow-sm"
                        placeholder="Subtask description"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Assignee *</label>
                        <select
                          name="assignedTo"
                          value={newSubtask.assignedTo}
                          onChange={handleSubtaskChange}
                          className="w-full px-3 py-2 bg-white border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all duration-200 outline-none text-sm shadow-sm"
                        >
                          <option value="">Select Member</option>
                          {teamMembers.map(member => {
                            const workload = getWorkloadStatus(member._id);
                            return (
                              <option 
                                key={member._id} 
                                value={member._id}
                                disabled={!workloadChecks[member._id]?.canAssign}
                              >
                                {member.name} ({workload.text})
                              </option>
                            );
                          })}
                        </select>
                      </div>

                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Priority</label>
                        <select
                          name="priority"
                          value={newSubtask.priority}
                          onChange={handleSubtaskChange}
                          className="w-full px-3 py-2 bg-white border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all duration-200 outline-none text-sm shadow-sm"
                        >
                          <option value="low">Low</option>
                          <option value="medium">Medium</option>
                          <option value="high">High</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Due Date</label>
                        <input
                          type="date"
                          name="dueDate"
                          value={newSubtask.dueDate}
                          onChange={handleSubtaskChange}
                          min={getTodayDate()}
                          className="w-full px-3 py-2 bg-white border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all duration-200 outline-none text-sm shadow-sm"
                        />
                      </div>

                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Est. Hours</label>
                        <input
                          type="number"
                          name="estimatedHours"
                          min="0"
                          step="0.5"
                          value={newSubtask.estimatedHours}
                          onChange={handleSubtaskChange}
                          className="w-full px-3 py-2 bg-white border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all duration-200 outline-none text-sm shadow-sm"
                        />
                      </div>
                    </div>

                    <div className="flex justify-end space-x-2 pt-2">
                      <button
                        type="button"
                        onClick={() => setShowSubtaskForm(false)}
                        className="px-4 py-2 text-sm font-medium text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 transition-all duration-200 shadow-sm"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleAddSubtask}
                        className="px-4 py-2 text-sm font-medium text-white bg-gradient-to-r from-indigo-600 to-purple-600 rounded-lg hover:from-indigo-700 hover:to-purple-700 transition-all duration-200 shadow-lg hover:shadow-xl"
                      >
                        Add Subtask
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Subtasks List */}
              {formData.subtasks.length > 0 ? (
                <div className="space-y-2 max-h-60 overflow-y-auto">
                  {formData.subtasks.map((subtask, index) => (
                    <div key={index} className="flex items-center justify-between p-3 bg-white border border-gray-200 rounded-lg shadow-sm hover:shadow-md transition-all duration-200">
                      <div className="flex-1">
                        <div className="flex items-center space-x-2">
                          <span className="text-sm font-medium text-gray-900">{subtask.title}</span>
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${
                            subtask.priority === 'high' ? 'bg-red-100 text-red-800 border-red-200' :
                            subtask.priority === 'medium' ? 'bg-yellow-100 text-yellow-800 border-yellow-200' :
                            'bg-green-100 text-green-800 border-green-200'
                          }`}>
                            {subtask.priority}
                          </span>
                        </div>
                        <p className="text-xs text-gray-500 mt-1">
                          Assigned to: {teamMembers.find(m => m._id === subtask.assignedTo)?.name || 'Unknown'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveSubtask(index)}
                        className="text-red-600 hover:text-red-800 p-1 hover:bg-red-50 rounded-lg transition-colors duration-200"
                      >
                        <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                        </svg>
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-gray-500 text-center py-4 bg-white rounded-lg border border-gray-200">
                  No subtasks added yet. Add subtasks to break down this task.
                </p>
              )}

              {formData.subtasks.length > 0 && (
                <p className="text-xs text-gray-500 mt-3 bg-green-50 p-2 rounded-lg border border-green-200">
                  ✅ Progress will be automatically calculated based on completed subtasks
                </p>
              )}
            </div>

            {/* Sequential Task Configuration */}
            <div className="border border-gray-200 rounded-2xl p-6 bg-gradient-to-br from-purple-50 to-white shadow-sm">
              <div className="flex items-center mb-4">
                <input
                  id="isSequential"
                  name="isSequential"
                  type="checkbox"
                  checked={formData.isSequential}
                  onChange={handleChange}
                  className="h-5 w-5 text-indigo-600 focus:ring-indigo-500 border-gray-300 rounded-lg"
                />
                <label htmlFor="isSequential" className="ml-3 block text-sm font-bold text-gray-900">
                  Sequential Task
                </label>
              </div>
              
              <p className="text-sm text-gray-600 mb-4 bg-blue-50 p-3 rounded-lg border border-blue-200">
                Sequential tasks require completion of prerequisite tasks before they can be started.
              </p>

              {formData.isSequential && (
                <div className="space-y-4">
                  {/* Sequential Order */}
                  <div>
                    <label className="block text-sm font-semibold text-gray-700 mb-2">
                      Sequential Order *
                    </label>
                    <input
                      type="number"
                      name="sequentialOrder"
                      min="1"
                      value={formData.sequentialOrder}
                      onChange={handleChange}
                      className="w-full px-4 py-3 bg-white border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all duration-200 outline-none shadow-sm"
                      placeholder="1"
                    />
                    <p className="mt-2 text-xs text-gray-500 bg-gray-50 p-2 rounded-lg">
                      Lower numbers are completed first
                    </p>
                  </div>

                  {/* Prerequisite Tasks */}
                  <div>
                    <label className="block text-sm font-semibold text-gray-700 mb-3">
                      Prerequisite Tasks *
                    </label>
                    <div className="max-h-40 overflow-y-auto border border-gray-200 rounded-xl p-4 space-y-2 bg-white shadow-inner">
                      {availablePrerequisites.length === 0 ? (
                        <p className="text-sm text-gray-500 text-center py-4">No tasks available as prerequisites</p>
                      ) : (
                        availablePrerequisites.map((availableTask) => (
                          <div key={availableTask._id} className="flex items-center p-2 hover:bg-gray-50 rounded-lg transition-colors duration-200">
                            <input
                              id={`prereq-${availableTask._id}`}
                              type="checkbox"
                              checked={formData.prerequisiteTasks.includes(availableTask._id)}
                              onChange={() => handlePrerequisiteChange(availableTask._id)}
                              className="h-4 w-4 text-indigo-600 focus:ring-indigo-500 border-gray-300 rounded"
                            />
                            <label htmlFor={`prereq-${availableTask._id}`} className="ml-3 block text-sm text-gray-900 flex-1">
                              <div className="flex items-center">
                                <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium mr-2 border ${
                                  availableTask.status === 'completed' ? 'bg-green-100 text-green-800 border-green-200' :
                                  availableTask.status === 'in-progress' ? 'bg-blue-100 text-blue-800 border-blue-200' :
                                  'bg-gray-100 text-gray-800 border-gray-200'
                                }`}>
                                  {availableTask.status}
                                </span>
                                <span>{availableTask.title}</span>
                              </div>
                            </label>
                          </div>
                        ))
                      )}
                    </div>
                    {formData.prerequisiteTasks.length === 0 && formData.isSequential && (
                      <p className="mt-2 text-xs text-red-500 bg-red-50 p-2 rounded-lg border border-red-200">
                        Sequential tasks must have at least one prerequisite
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Assign to Team Members */}
            {teamMembers.length > 0 && (
              <div className="border border-gray-200 rounded-2xl p-6 bg-gradient-to-br from-green-50 to-white shadow-sm">
                <label className="block text-sm font-semibold text-gray-700 mb-3">
                  Assign to Team Members
                </label>
                <div className="max-h-60 overflow-y-auto space-y-2">
                  {teamMembers.map((member) => {
                    const workload = getWorkloadStatus(member._id);
                    return (
                      <div key={member._id} className="flex items-center p-3 bg-white border border-gray-200 rounded-lg shadow-sm hover:shadow-md transition-all duration-200">
                        <input
                          id={`member-${member._id}`}
                          type="checkbox"
                          checked={formData.assignedTo.includes(member._id)}
                          onChange={() => handleAssigneeChange(member._id)}
                          disabled={!workloadChecks[member._id]?.canAssign}
                          className="h-4 w-4 text-indigo-600 focus:ring-indigo-500 border-gray-300 rounded disabled:opacity-50"
                        />
                        <label htmlFor={`member-${member._id}`} className="ml-3 block text-sm text-gray-900 flex-1">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center">
                              <div className="h-8 w-8 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-xl flex items-center justify-center mr-3 shadow-sm">
                                <span className="text-white text-xs font-medium">
                                  {member.name?.charAt(0).toUpperCase()}
                                </span>
                              </div>
                              <div>
                                <div className="font-medium">{member.name}</div>
                                <div className="text-xs text-gray-500">{member.email}</div>
                              </div>
                            </div>
                            <span className={`text-xs px-2 py-1 rounded-full border ${workload.color} ${
                              workload.color.includes('red') ? 'bg-red-50 border-red-200' : 'bg-green-50 border-green-200'
                            }`}>
                              {workload.text}
                            </span>
                          </div>
                        </label>
                      </div>
                    );
                  })}
                </div>
                <p className="mt-3 text-xs text-gray-500 bg-gray-50 p-2 rounded-lg border border-gray-200">
                  Selected team members will receive notifications and can track progress.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex justify-end space-x-4 pt-6 border-t border-gray-200">
          <button
            type="button"
            onClick={onCancel}
            className="px-6 py-3 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-xl hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-gray-500 transition-all duration-200 shadow-lg hover:shadow-xl"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={loading}
            className="px-6 py-3 text-sm font-medium text-white bg-gradient-to-r from-indigo-600 to-purple-600 border border-transparent rounded-xl hover:from-indigo-700 hover:to-purple-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-200 shadow-2xl hover:shadow-3xl"
          >
            {loading ? (
              <div className="flex items-center">
                <svg className="animate-spin -ml-1 mr-3 h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                </svg>
                {task ? 'Updating...' : 'Creating...'}
              </div>
            ) : (
              task ? 'Update Task' : 'Create Task'
            )}
          </button>
        </div>
      </form>
    </div>
  );
};

export default TaskForm;