// services/api.js
// Simple hardcoded API URL - works in all React environments
const API_BASE_URL = 'http://localhost:5000/api';

// Get token from localStorage
const getAuthToken = () => {
  return localStorage.getItem('token');
};

// Create headers with auth token
const createHeaders = (includeAuth = true) => {
  const headers = {
    'Content-Type': 'application/json',
  };
  
  if (includeAuth) {
    const token = getAuthToken();
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
  }
  
  return headers;
};

// Generic API request function
const apiRequest = async (endpoint, options = {}) => {
  const url = `${API_BASE_URL}${endpoint}`;
  const config = {
    ...options,
    headers: {
      ...createHeaders(options.auth !== false),
      ...options.headers,
    },
  };

  try {
    console.log('API Request:', url, config.method || 'GET'); // Debug logging
    // If body is FormData, remove Content-Type header so browser can set multipart boundary
    if (config.body instanceof FormData) {
      if (config.headers && config.headers['Content-Type']) {
        delete config.headers['Content-Type'];
      }
    }

    const response = await fetch(url, config);
    
    // ✅ FIX: Better handling for 401 Unauthorized (token expired/invalid)
    if (response.status === 401) {
      console.error('🔴 Unauthorized - Token may be invalid or expired');
      // Remove invalid token
      localStorage.removeItem('token');
      // Optionally redirect to login or trigger logout
      // window.location.href = '/login';
      throw new Error('Session expired. Please login again.');
    }
    
    const data = await response.json();

    if (!response.ok) {
      console.error('API Error:', data);
      throw new Error(data.error || `HTTP error! status: ${response.status}`);
    }

    return { data, status: response.status };
  } catch (error) {
    console.error(`API request failed:`, error);
    throw error;
  }
};

// Auth API
export const authAPI = {
  login: (email, password) =>
    apiRequest('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
      auth: false,
    }),

  register: (userData) =>
    apiRequest('/auth/register', {
      method: 'POST',
      body: JSON.stringify(userData),
      auth: false,
    }),

  getProfile: () => apiRequest('/auth/me'),

  updateProfile: (userData) =>
    apiRequest('/auth/profile', {
      method: 'PUT',
      body: JSON.stringify(userData),
    }),

  changePassword: (passwordData) =>
    apiRequest('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify(passwordData),
    }),

  logout: () => apiRequest('/auth/logout', { method: 'POST' }),

  getManagers: () => apiRequest('/auth/managers', { auth: false }),

  checkAdmin: () => apiRequest('/auth/check-admin', { auth: false }),
};

// Users API
export const usersAPI = {
  getUsers: (params = {}) => {
    const queryString = new URLSearchParams(params).toString();
    return apiRequest(`/users${queryString ? `?${queryString}` : ''}`);
  },

  getUserById: (id) => apiRequest(`/users/${id}`),

  createUser: (userData) =>
    apiRequest('/users', {
      method: 'POST',
      body: JSON.stringify(userData),
    }),

  updateUser: (id, userData) =>
    apiRequest(`/users/${id}`, {
      method: 'PUT',
      body: JSON.stringify(userData),
    }),

  deleteUser: (id) =>
    apiRequest(`/users/${id}`, {
      method: 'DELETE',
    }),

  getUserStats: () => apiRequest('/users/stats'),

  getTeamMembers: (managerId) =>
    apiRequest(`/users/team/${managerId}`),

  updatePermissions: (id, permissions) =>
    apiRequest(`/users/${id}/permissions`, {
      method: 'PUT',
      body: JSON.stringify({ permissions }),
    }),

  updateProfile: (userData) =>
    apiRequest('/users/profile', {
      method: 'PUT',
      body: JSON.stringify(userData),
    }),
};
  

// Tasks API
export const tasksAPI = {
  getTasks: (params = {}) => {
    const queryString = new URLSearchParams(params).toString();
    return apiRequest(`/tasks${queryString ? `?${queryString}` : ''}`);
  },

  getTaskById: (id) => apiRequest(`/tasks/${id}`),

  createTask: (taskData) =>
    apiRequest('/tasks', {
      method: 'POST',
      body: JSON.stringify(taskData),
    }),

  updateTask: (id, taskData) =>
    apiRequest(`/tasks/${id}`, {
      method: 'PUT',
      body: JSON.stringify(taskData),
    }),

  updateTaskProgress: (id, progressData) =>
    apiRequest(`/tasks/${id}/progress`, {
      method: 'PUT',
      body: JSON.stringify(progressData),
    }),

  deleteTask: (id) =>
    apiRequest(`/tasks/${id}`, {
      method: 'DELETE',
    }),

  joinTask: (inviteCode) =>
    apiRequest(`/tasks/join/${inviteCode}`, {
      method: 'POST',
    }),

  generateInviteCode: (taskId) =>
    apiRequest(`/tasks/${taskId}/generate-invite`, {
      method: 'POST',
    }),
  
  // UPDATED: Comment endpoints with reply support
  getTaskComments: (taskId) =>
    apiRequest(`/tasks/${taskId}/comments`),

  addComment: (taskId, content, parentComment = null) =>
    apiRequest(`/tasks/${taskId}/comments`, {
      method: 'POST',
      body: JSON.stringify({ content, parentComment }),
    }),

  updateComment: (commentId, content) =>
    apiRequest(`/tasks/comments/${commentId}`, {
      method: 'PUT',
      body: JSON.stringify({ content }),
    }),

  deleteComment: (commentId) =>
    apiRequest(`/tasks/comments/${commentId}`, {
      method: 'DELETE',
    }),

  // NEW: Subtask management
  getTaskSubtasks: (taskId) =>
    apiRequest(`/tasks/${taskId}/subtasks`),

  addSubtask: (taskId, subtaskData) =>
    apiRequest(`/tasks/${taskId}/subtasks`, {
      method: 'POST',
      body: JSON.stringify(subtaskData),
    }),

  updateSubtask: (taskId, subtaskId, updateData) =>
    apiRequest(`/tasks/${taskId}/subtasks/${subtaskId}`, {
      method: 'PUT',
      body: JSON.stringify(updateData),
    }),

  deleteSubtask: (taskId, subtaskId) =>
    apiRequest(`/tasks/${taskId}/subtasks/${subtaskId}`, {
      method: 'DELETE',
    }),
  

  // NEW: Workload management
  getMemberWorkload: (memberId) =>
    apiRequest(`/tasks/members/${memberId}/workload`),

  uploadFile: (taskId, file, complete = false) => {
    const formData = new FormData();
    formData.append('file', file);
    return apiRequest(`/tasks/${taskId}/upload${complete ? '?complete=true' : ''}`, {
      method: 'POST',
      body: formData,
      // Only send Authorization header here; apiRequest will avoid setting Content-Type for FormData
      headers: {
        'Authorization': `Bearer ${getAuthToken()}`,
      },
    });
  },

  getTaskAnalytics: (managerId) => 
    apiRequest(`/tasks/analytics/${managerId}`),

  getTaskStats: () => apiRequest('/tasks/stats/overview'),

  // FIXED: Correct prerequisite completion check method
  checkPrerequisiteCompletion: (taskId) => 
    apiRequest(`/tasks/${taskId}/prerequisite-status`),

  searchTasks: (query, filters = {}) => {
    const params = { search: query, ...filters };
    const queryString = new URLSearchParams(params).toString();
    return apiRequest(`/tasks${queryString ? `?${queryString}` : ''}`);
  },
};

export default { authAPI, usersAPI, tasksAPI };