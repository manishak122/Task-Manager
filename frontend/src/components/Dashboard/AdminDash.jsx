import React, { useState, useEffect } from 'react';
import { usersAPI, tasksAPI } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import Header from '../Common/Header';

const AdminDash = () => {
  const { user } = useAuth();
  const [stats, setStats] = useState({
    totalUsers: 0,
    roleDistribution: { admin: 0, manager: 0, member: 0 },
    activeTasks: 0,
    recentUsers: []
  });
  const [users, setUsers] = useState([]);
  const [managers, setManagers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState('overview');
  const [showCreateManager, setShowCreateManager] = useState(false);
  const [newManager, setNewManager] = useState({ name: '', email: '', password: '' });

  useEffect(() => {
    if (user && user.role === 'admin') {
      fetchDashboardData();
    }
  }, [user]);

  const fetchDashboardData = async () => {
    try {
      setLoading(true);
      setError('');
      
      console.log('Fetching dashboard data...');
      
      // Fetch all data with proper error handling
      const promises = [
        usersAPI.getUserStats().catch(err => {
          console.error('getUserStats error:', err);
          return { data: { totalUsers: 0, roleDistribution: {}, recentUsers: [] } };
        }),
        
        usersAPI.getUsers({ role: 'manager' }).catch(err => {
          console.error('getUsers (managers) error:', err);
          return { data: { users: [] } };
        }),
        
        usersAPI.getUsers().catch(err => {
          console.error('getUsers (all) error:', err);
          return { data: { users: [] } };
        }),
        
        tasksAPI.getTaskStats().catch(err => {
          console.error('getTaskStats error:', err);
          return { data: { totalTasks: 0, activeTasks: 0 } };
        })
      ];

      const [statsResponse, managersResponse, usersResponse, taskStatsResponse] = await Promise.all(promises);
      
      console.log('API Responses:', {
        stats: statsResponse,
        managers: managersResponse, 
        users: usersResponse,
        taskStats: taskStatsResponse
      });

      // Process stats data with fallbacks
      const statsData = statsResponse.data || {};
      const taskData = taskStatsResponse.data || {};
      const allUsers = usersResponse.data?.users || [];
      
      // Calculate role distribution from actual users if API doesn't provide it
      const roleDistribution = statsData.roleDistribution || {};
      if (Object.keys(roleDistribution).length === 0 && allUsers.length > 0) {
        roleDistribution.admin = allUsers.filter(u => u.role === 'admin').length;
        roleDistribution.manager = allUsers.filter(u => u.role === 'manager').length;
        roleDistribution.member = allUsers.filter(u => u.role === 'member').length;
      }
      
      setStats({
        totalUsers: statsData.totalUsers || allUsers.length || 0,
        roleDistribution: {
          admin: roleDistribution.admin || 0,
          manager: roleDistribution.manager || 0,
          member: roleDistribution.member || 0
        },
        activeTasks: taskData.totalTasks || taskData.activeTasks || 0,
        recentUsers: statsData.recentUsers || allUsers.slice(0, 5) || []
      });

      // Set managers and users
      setManagers(managersResponse.data?.users || []);
      setUsers(allUsers);

      console.log('Dashboard data loaded successfully');

    } catch (error) {
      console.error('Critical error in fetchDashboardData:', error);
      setError(`Failed to load dashboard data: ${error.message}. Please check if the server is running.`);
      
      // Set empty defaults
      setStats({
        totalUsers: 0,
        roleDistribution: { admin: 0, manager: 0, member: 0 },
        activeTasks: 0,
        recentUsers: []
      });
      setManagers([]);
      setUsers([]);
    } finally {
      setLoading(false);
    }
  };

  const handleCreateManager = async (e) => {
  e.preventDefault();
  console.log('📝 Creating manager with data:', newManager);
  
  try {
    setLoading(true);
    setError('');
    
    const response = await usersAPI.createUser({ 
      ...newManager, 
      role: 'manager' 
    });
    
    console.log('✅ Manager created successfully:', response.data);
    
    setNewManager({ name: '', email: '', password: '' });
    setShowCreateManager(false);
    await fetchDashboardData();
    
  } catch (error) {
    console.error('❌ Failed to create manager:', error);
    console.error('❌ Error response:', error.response?.data);
    
    const errorMessage = error.response?.data?.error || error.message || 'Failed to create manager';
    setError(`Failed to create manager: ${errorMessage}`);
  } finally {
    setLoading(false);
  }
};

  const handleDeactivateUser = async (userId) => {
    if (window.confirm('Are you sure you want to deactivate this user?')) {
      try {
        await usersAPI.deleteUser(userId);
        await fetchDashboardData();
      } catch (error) {
        console.error('Failed to deactivate user:', error);
        setError('Failed to deactivate user. Please try again.');
      }
    }
  };

  const StatCard = ({ title, value, icon, color, trend }) => (
    <div className="bg-white rounded-2xl shadow-lg p-6 border border-gray-100 hover:shadow-xl transition-all duration-300">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm font-medium text-gray-600 mb-1">{title}</p>
          <p className="text-3xl font-bold text-gray-900">{value || 0}</p>
          {trend && (
            <p className={`text-xs mt-1 ${trend > 0 ? 'text-green-600' : 'text-red-600'}`}>
              {trend > 0 ? '↗' : '↘'} {Math.abs(trend)}% from last month
            </p>
          )}
        </div>
        <div className={`p-4 rounded-2xl ${color} bg-gradient-to-br ${color.includes('blue') ? 'from-blue-500 to-blue-600' : color.includes('green') ? 'from-green-500 to-green-600' : color.includes('purple') ? 'from-purple-500 to-purple-600' : 'from-orange-500 to-orange-600'}`}>
          {icon}
        </div>
      </div>
    </div>
  );

  // Check if user is admin
  if (!user || user.role !== 'admin') {
    return (
      <div className="min-h-screen bg-gradient-to-br from-gray-50 to-blue-50 flex items-center justify-center">
        <div className="text-center bg-white rounded-3xl shadow-2xl p-12 max-w-md mx-4">
          <div className="w-20 h-20 bg-red-100 rounded-2xl flex items-center justify-center mx-auto mb-6">
            <svg className="w-10 h-10 text-red-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
            </svg>
          </div>
          <h2 className="text-2xl font-bold text-gray-900 mb-2">Access Denied</h2>
          <p className="text-gray-600">You need admin privileges to access this dashboard.</p>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-gray-50 to-blue-50">
        <Header />
        <div className="pt-20 flex justify-center items-center h-64">
          <div className="animate-spin rounded-full h-16 w-16 border-b-2 border-indigo-600"></div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 to-blue-50">
      <Header />
      <div className="pt-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          {/* Header Section */}
          <div className="mb-8">
            <div className="bg-white rounded-3xl shadow-lg p-8 border border-gray-100">
              <h1 className="text-4xl font-bold bg-gradient-to-r from-gray-800 to-gray-600 bg-clip-text text-transparent mb-2">
                Admin Dashboard
              </h1>
              <p className="text-gray-600 text-lg">Manage your entire organization</p>
            </div>
          </div>

          {error && (
            <div className="mb-6 bg-red-50 border-l-4 border-red-500 rounded-2xl p-6 shadow-lg">
              <div className="flex justify-between items-start">
                <div className="flex items-start">
                  <svg className="h-6 w-6 text-red-500 mr-3 mt-0.5" viewBox="0 0 20 20" fill="currentColor">
                    <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
                  </svg>
                  <div>
                    <p className="font-medium text-red-800">Error loading dashboard data:</p>
                    <p className="mt-1 text-red-700">{error}</p>
                    <button
                      onClick={fetchDashboardData}
                      className="mt-3 text-sm bg-red-600 text-white px-4 py-2 rounded-xl hover:bg-red-700 transition-colors duration-200"
                    >
                      Retry Loading Data
                    </button>
                  </div>
                </div>
                <button 
                  onClick={() => setError('')} 
                  className="text-red-500 hover:text-red-700 text-xl transition-colors duration-200"
                >
                  ×
                </button>
              </div>
            </div>
          )}

          {/* Tab Navigation */}
          <div className="bg-white rounded-2xl shadow-lg p-2 mb-8 border border-gray-100">
            <nav className="flex space-x-2">
              {['overview', 'managers', 'users'].map((tab) => (
                <button
                  key={tab}
                  onClick={() => setActiveTab(tab)}
                  className={`flex-1 py-3 px-6 rounded-xl font-medium text-sm transition-all duration-200 ${
                    activeTab === tab
                      ? 'bg-gradient-to-r from-indigo-500 to-purple-600 text-white shadow-lg'
                      : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50'
                  }`}
                >
                  {tab.charAt(0).toUpperCase() + tab.slice(1)}
                </button>
              ))}
            </nav>
          </div>

          {/* Overview Tab */}
          {activeTab === 'overview' && (
            <div className="space-y-8">
              {/* Stats Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                <StatCard
                  title="Total Users"
                  value={stats.totalUsers}
                  icon={<svg className="h-6 w-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197m13.5 0a4 4 0 11-8 0 4 4 0 018 0z" />
                  </svg>}
                  color="bg-gradient-to-br from-blue-500 to-blue-600"
                />
                <StatCard
                  title="Managers"
                  value={stats.roleDistribution.manager}
                  icon={<svg className="h-6 w-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                  </svg>}
                  color="bg-gradient-to-br from-green-500 to-green-600"
                />
                <StatCard
                  title="Members"
                  value={stats.roleDistribution.member}
                  icon={<svg className="h-6 w-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
                  </svg>}
                  color="bg-gradient-to-br from-purple-500 to-purple-600"
                />
                <StatCard
                  title="Active Tasks"
                  value={stats.activeTasks}
                  icon={<svg className="h-6 w-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v10a2 2 0 002 2h8a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                  </svg>}
                  color="bg-gradient-to-br from-orange-500 to-orange-600"
                />
              </div>

              {/* Recent Activity */}
              <div className="bg-white rounded-2xl shadow-lg p-8 border border-gray-100">
                <div className="flex items-center justify-between mb-6">
                  <h3 className="text-xl font-bold text-gray-900">Recent Users</h3>
                  <span className="bg-indigo-100 text-indigo-800 text-sm font-medium px-3 py-1 rounded-full">
                    {stats.recentUsers?.length || 0} users
                  </span>
                </div>
                {stats.recentUsers && stats.recentUsers.length > 0 ? (
                  <div className="space-y-4">
                    {stats.recentUsers.map((recentUser) => (
                      <div key={recentUser._id} className="flex items-center justify-between p-4 bg-gray-50 rounded-xl hover:bg-gray-100 transition-colors duration-200">
                        <div className="flex items-center">
                          <div className="h-12 w-12 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-xl flex items-center justify-center shadow-lg">
                            <span className="text-white font-medium text-sm">
                              {recentUser.name?.charAt(0).toUpperCase()}
                            </span>
                          </div>
                          <div className="ml-4">
                            <p className="text-sm font-medium text-gray-900">{recentUser.name}</p>
                            <p className="text-sm text-gray-500">{recentUser.email}</p>
                          </div>
                        </div>
                        <div className="text-right">
                          <span className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-medium ${
                            recentUser.role === 'admin' ? 'bg-red-100 text-red-800' :
                            recentUser.role === 'manager' ? 'bg-blue-100 text-blue-800' :
                            'bg-green-100 text-green-800'
                          }`}>
                            {recentUser.role}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-center py-8">
                    <svg className="mx-auto h-12 w-12 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197m13.5 0a4 4 0 11-8 0 4 4 0 018 0z" />
                    </svg>
                    <p className="mt-2 text-gray-500">No recent users found.</p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Managers Tab */}
          {activeTab === 'managers' && (
            <div className="space-y-6">
              <div className="flex justify-between items-center">
                <h2 className="text-2xl font-bold text-gray-900">Managers</h2>
                <button
                  onClick={() => setShowCreateManager(true)}
                  className="bg-gradient-to-r from-indigo-600 to-purple-600 text-white px-6 py-3 rounded-xl hover:from-indigo-700 hover:to-purple-700 transition-all duration-200 shadow-lg flex items-center"
                >
                  <svg className="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
                  </svg>
                  Add Manager
                </button>
              </div>

              {/* Create Manager Modal */}
              {showCreateManager && (
                <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
                  <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md">
                    <div className="p-6 border-b border-gray-200">
                      <h3 className="text-xl font-bold text-gray-900">Create New Manager</h3>
                    </div>
                    <form onSubmit={handleCreateManager} className="p-6 space-y-4">
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">Name</label>
                        <input
                          type="text"
                          required
                          value={newManager.name}
                          onChange={(e) => setNewManager({...newManager, name: e.target.value})}
                          className="w-full px-4 py-3 bg-white border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all duration-200 outline-none"
                          placeholder="Enter full name"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">Email</label>
                        <input
                          type="email"
                          required
                          value={newManager.email}
                          onChange={(e) => setNewManager({...newManager, email: e.target.value})}
                          className="w-full px-4 py-3 bg-white border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all duration-200 outline-none"
                          placeholder="Enter email address"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">Password</label>
                        <input
                          type="password"
                          required
                          value={newManager.password}
                          onChange={(e) => setNewManager({...newManager, password: e.target.value})}
                          className="w-full px-4 py-3 bg-white border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all duration-200 outline-none"
                          placeholder="Enter password"
                        />
                      </div>
                      <div className="flex justify-end space-x-3 pt-4">
                        <button
                          type="button"
                          onClick={() => setShowCreateManager(false)}
                          className="px-6 py-3 text-sm font-medium text-gray-700 bg-gray-100 rounded-xl hover:bg-gray-200 transition-colors duration-200"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          className="px-6 py-3 text-sm font-medium text-white bg-gradient-to-r from-indigo-600 to-purple-600 rounded-xl hover:from-indigo-700 hover:to-purple-700 transition-all duration-200"
                        >
                          Create Manager
                        </button>
                      </div>
                    </form>
                  </div>
                </div>
              )}

              {/* Managers List */}
              <div className="bg-white rounded-2xl shadow-lg border border-gray-100 overflow-hidden">
                {managers.length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-gray-200">
                      <thead className="bg-gray-50">
                        <tr>
                          <th className="px-6 py-4 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Manager</th>
                          <th className="px-6 py-4 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Team Size</th>
                          <th className="px-6 py-4 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Status</th>
                          <th className="px-6 py-4 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="bg-white divide-y divide-gray-200">
                        {managers.map((manager) => (
                          <tr key={manager._id} className="hover:bg-gray-50 transition-colors duration-200">
                            <td className="px-6 py-4 whitespace-nowrap">
                              <div className="flex items-center">
                                <div className="h-10 w-10 flex-shrink-0">
                                  <div className="h-10 w-10 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-xl flex items-center justify-center shadow">
                                    <span className="text-white font-medium text-sm">
                                      {manager.name?.charAt(0).toUpperCase()}
                                    </span>
                                  </div>
                                </div>
                                <div className="ml-4">
                                  <div className="text-sm font-medium text-gray-900">{manager.name}</div>
                                  <div className="text-sm text-gray-500">{manager.email}</div>
                                </div>
                              </div>
                            </td>
                            <td className="px-6 py-4 whitespace-nowrap">
                              <span className="text-sm text-gray-900">{manager.teamCount || 0} members</span>
                            </td>
                            <td className="px-6 py-4 whitespace-nowrap">
                              <span className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-medium ${
                                manager.isActive !== false ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'
                              }`}>
                                {manager.isActive !== false ? 'Active' : 'Inactive'}
                              </span>
                            </td>
                            <td className="px-6 py-4 whitespace-nowrap text-sm font-medium">
                              <button
                                onClick={() => handleDeactivateUser(manager._id)}
                                className="text-red-600 hover:text-red-900 transition-colors duration-200"
                              >
                                Deactivate
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="text-center py-12">
                    <svg className="mx-auto h-12 w-12 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197m13.5 0a4 4 0 11-8 0 4 4 0 018 0z" />
                    </svg>
                    <h3 className="mt-2 text-sm font-medium text-gray-900">No managers found</h3>
                    <p className="mt-1 text-sm text-gray-500">Create your first manager using the button above.</p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Users Tab */}
          {activeTab === 'users' && (
            <div className="space-y-6">
              <h2 className="text-2xl font-bold text-gray-900">All Users</h2>
              <div className="bg-white rounded-2xl shadow-lg border border-gray-100 overflow-hidden">
                {users.length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-gray-200">
                      <thead className="bg-gray-50">
                        <tr>
                          <th className="px-6 py-4 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">User</th>
                          <th className="px-6 py-4 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Role</th>
                          <th className="px-6 py-4 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Status</th>
                          <th className="px-6 py-4 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="bg-white divide-y divide-gray-200">
                        {users.map((user) => (
                          <tr key={user._id} className="hover:bg-gray-50 transition-colors duration-200">
                            <td className="px-6 py-4 whitespace-nowrap">
                              <div className="flex items-center">
                                <div className="h-10 w-10 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-xl flex items-center justify-center shadow">
                                  <span className="text-white font-medium text-sm">
                                    {user.name?.charAt(0).toUpperCase()}
                                  </span>
                                </div>
                                <div className="ml-4">
                                  <div className="text-sm font-medium text-gray-900">{user.name}</div>
                                  <div className="text-sm text-gray-500">{user.email}</div>
                                </div>
                              </div>
                            </td>
                            <td className="px-6 py-4 whitespace-nowrap">
                              <span className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-medium ${
                                user.role === 'admin' ? 'bg-red-100 text-red-800' :
                                user.role === 'manager' ? 'bg-blue-100 text-blue-800' :
                                'bg-green-100 text-green-800'
                              }`}>
                                {user.role}
                              </span>
                            </td>
                            <td className="px-6 py-4 whitespace-nowrap">
                              <span className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-medium ${
                                user.isActive !== false ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'
                              }`}>
                                {user.isActive !== false ? 'Active' : 'Inactive'}
                              </span>
                            </td>
                            <td className="px-6 py-4 whitespace-nowrap text-sm font-medium">
                              <button
                                onClick={() => handleDeactivateUser(user._id)}
                                className="text-red-600 hover:text-red-900 transition-colors duration-200"
                                disabled={user.role === 'admin'}
                              >
                                {user.role === 'admin' ? 'Protected' : 'Deactivate'}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="text-center py-12">
                    <svg className="mx-auto h-12 w-12 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197m13.5 0a4 4 0 11-8 0 4 4 0 018 0z" />
                    </svg>
                    <p className="mt-2 text-gray-500">No users found.</p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Tasks Tab }
         {activeTab === 'tasks' && (
            <div className="space-y-6">
              <h2 className="text-2xl font-bold text-gray-900">Task Overview</h2>
              <div className="bg-white rounded-2xl shadow-lg p-8 border border-gray-100">
                <div className="text-center">
                  <svg className="mx-auto h-16 w-16 text-gray-400 mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v10a2 2 0 002 2h8a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                  </svg>
                  <h3 className="text-lg font-medium text-gray-900 mb-2">Task Management</h3>
                  <p className="text-gray-600 mb-4">Task management functionality coming soon...</p>
                  <div className="bg-gradient-to-r from-indigo-50 to-purple-50 rounded-xl p-4 inline-block">
                    <p className="text-sm text-indigo-700 font-medium">Total Active Tasks: {stats.activeTasks}</p>
                  </div>
                </div>
              </div>
            </div>
          )}*/}
        </div>
      </div>
    </div>
  );
};

export default AdminDash;