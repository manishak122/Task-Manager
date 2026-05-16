const jwt = require('jsonwebtoken');
const User = require('../models/User');

// Verify JWT token
const authenticateToken = async (req, res, next) => {
  const token = req.header('Authorization')?.replace('Bearer ', '');
  
  if (!token) {
    return res.status(401).json({ error: 'Access denied. No token provided.' });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'your-secret-key');
    const user = await User.findById(decoded.userId).select('-password');
    
    if (!user || !user.isActive) {
      return res.status(401).json({ error: 'Invalid token or user inactive.' });
    }

    req.user = user;
    next();
  } catch (error) {
    res.status(401).json({ error: 'Invalid token.' });
  }
};

// Role-based authorization middleware
const authorizeRole = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }

    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ 
        error: `Access denied. Required roles: ${roles.join(', ')}` 
      });
    }

    next();
  };
};

// Permission-based authorization
const authorizePermission = (permission) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }

    if (!req.user.permissions[permission]) {
      return res.status(403).json({ 
        error: `Access denied. Missing permission: ${permission}` 
      });
    }

    next();
  };
};

// Team access control (Manager can only access their team's data)
const authorizeTeamAccess = async (req, res, next) => {
  try {
    const user = req.user;
    const targetUserId = req.params.userId || req.body.userId;

    if (user.role === 'admin') {
      // Admin can access everything
      return next();
    }

    if (user.role === 'manager') {
      // Manager can access their own data and their team members
      if (targetUserId) {
        const targetUser = await User.findById(targetUserId);
        if (!targetUser) {
          return res.status(404).json({ error: 'User not found.' });
        }

        if (targetUser._id.toString() !== user._id.toString() && 
            targetUser.managerId?.toString() !== user._id.toString()) {
          return res.status(403).json({ error: 'Access denied to this team member.' });
        }
      }
      return next();
    }

    if (user.role === 'member') {
      // Members can only access their own data
      if (targetUserId && targetUserId !== user._id.toString()) {
        return res.status(403).json({ error: 'Access denied.' });
      }
      return next();
    }

    res.status(403).json({ error: 'Invalid role.' });
  } catch (error) {
    res.status(500).json({ error: 'Authorization check failed.' });
  }
};

// Task access control (users can only access tasks in their hierarchy)
const authorizeTaskAccess = async (req, res, next) => {
  try {
    const user = req.user;
    const taskId = req.params.taskId || req.params.id;

    if (user.role === 'admin') {
      return next();
    }

    if (taskId) {
      const Task = require('../models/Task');
      const task = await Task.findById(taskId);
      
      if (!task) {
        return res.status(404).json({ error: 'Task not found.' });
      }

      if (user.role === 'manager') {
        
        if (task.managerId.toString() !== user._id.toString()) {
          return res.status(403).json({ error: 'Access denied to this task.' });
        }
      } else if (user.role === 'member') {
        
        const isAssigned = task.assignedTo.some(id => id.toString() === user._id.toString());
        const isFromManager = task.managerId.toString() === user.managerId?.toString();
        
        if (!isAssigned && !isFromManager) {
          return res.status(403).json({ error: 'Access denied to this task.' });
        }m  
      }
    }

    next();
  } catch (error) {
    res.status(500).json({ error: 'Task authorization check failed.' });
  }
};

// Generate JWT token
const generateToken = (userId) => {
  return jwt.sign(
    { userId }, 
    process.env.JWT_SECRET || 'your-secret-key', 
    { expiresIn: '7d' }
  );
};

module.exports = {
  authenticateToken,
  authorizeRole,
  authorizePermission,
  authorizeTeamAccess,
  authorizeTaskAccess,
  generateToken
};