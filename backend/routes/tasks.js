const express = require('express');
const router = express.Router();
const Task = require('../models/Task');
const User = require('../models/User');
const mongoose = require('mongoose');
const multer = require('multer');
const path = require('path');
const {
  authenticateToken,
  authorizeRole,
  authorizePermission,
  authorizeTaskAccess
} = require('../middleware/auth');

// Import models with error handling
let Comment, ActivityLog, Notification;
try {
  const commentModels = require('../models/Comment');
  Comment = commentModels.Comment;
  ActivityLog = commentModels.ActivityLog;
  Notification = commentModels.Notification;
} catch (error) {
  console.log('Comment models not found, some features may be limited');
  Comment = class { static async find() { return []; } };
  ActivityLog = class { constructor() {} async save() {} };
  Notification = class { static async createTaskMemberNotification() {} };
}

// File upload configuration
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, 'uploads/');
  },
  filename: (req, file, cb) => {
    cb(null, Date.now() + '-' + file.originalname);
  }
});

const upload = multer({ 
  storage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowedTypes = /jpeg|jpg|png|gif|pdf|doc|docx|txt|zip|rar/;
    const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
    const mimetype = allowedTypes.test(file.mimetype);
    
    if (mimetype && extname) {
      return cb(null, true);
    } else {
      cb(new Error('Invalid file type'));
    }
  }
});

// Enhanced notification helper
const createTaskNotifications = async (task, type, userId, actionDetails = {}) => {
  try {
    if (Notification.createTaskMemberNotification) {
      await Notification.createTaskMemberNotification(
        task, 
        type, 
        userId, 
        actionDetails.title || 'Task Updated', 
        actionDetails.message || `Task "${task.title}" has been updated`
      );
    }
  } catch (error) {
    console.error('Error creating notifications:', error);
  }
};

// Enhanced helper function to check if prerequisites are completed
const checkPrerequisites = async (taskId, prerequisiteTasks) => {
  if (!prerequisiteTasks || prerequisiteTasks.length === 0) {
    return { canStart: true, incompletePrereqs: [], prerequisites: [] };
  }

  try {
    const prerequisites = await Task.find({
      _id: { $in: prerequisiteTasks }
    }).select('title status progress _id');

    const incompletePrereqs = prerequisites.filter(prereq => prereq.status !== 'completed');
    
    console.log(`[Sequential Check] Task ${taskId}: ${incompletePrereqs.length} incomplete prerequisites out of ${prerequisites.length}`);
    
    return {
      canStart: incompletePrereqs.length === 0,
      incompletePrereqs,
      prerequisites
    };
  } catch (error) {
    console.error('Error checking prerequisites:', error);
    return { canStart: false, incompletePrereqs: [], prerequisites: [] };
  }
};

// Enhanced validation for sequential tasks
const validateSequentialConstraints = async (task, newProgress = null, newStatus = null) => {
  if (!task.isSequential || !task.prerequisiteTasks || task.prerequisiteTasks.length === 0) {
    return { isValid: true, error: null };
  }

  const attemptingProgress = newProgress !== null && newProgress > 0;
  const attemptingStatusChange = newStatus && newStatus !== 'todo';
  const currentTaskHasProgress = task.progress > 0 || task.status !== 'todo';
  
  if (!attemptingProgress && !attemptingStatusChange && !currentTaskHasProgress) {
    return { isValid: true, error: null };
  }

  const prerequisiteCheck = await checkPrerequisites(task._id, task.prerequisiteTasks);
  
  if (!prerequisiteCheck.canStart && (attemptingProgress || attemptingStatusChange || currentTaskHasProgress)) {
    const incompleteNames = prerequisiteCheck.incompletePrereqs.map(p => `"${p.title}" (${p.progress}%)`).join(', ');
    return {
      isValid: false,
      error: `Cannot start this sequential task. Complete ALL prerequisites first: ${incompleteNames}`,
      incompletePrerequisites: prerequisiteCheck.incompletePrereqs
    };
  }

  return { isValid: true, error: null };
};

// NEW: Helper to unlock dependent tasks when a task is completed
const unlockDependentTasks = async (completedTask) => {
  try {
    // Find all tasks that have this task as a prerequisite
    const dependentTasks = await Task.find({
      prerequisiteTasks: completedTask._id,
      isSequential: true
    }).populate('prerequisiteTasks', 'title status progress _id');

    console.log(`🔓 Checking ${dependentTasks.length} dependent tasks for completed task "${completedTask.title}"`);

    for (const dependentTask of dependentTasks) {
      const canStart = await dependentTask.canStart();
      
      if (canStart.canStart) {
        console.log(`✅ Task "${dependentTask.title}" is now unlocked! All prerequisites completed.`);
        
        // Create activity log for unlocking
        try {
          await new ActivityLog({
            userId: completedTask.createdBy,
            action: 'task_unlocked',
            targetId: dependentTask._id,
            targetModel: 'Task',
            details: `Task "${dependentTask.title}" unlocked - all prerequisites completed`,
            metadata: {
              completedPrerequisite: completedTask.title,
              dependentTask: dependentTask.title
            }
          }).save();
        } catch (logError) {
          console.error('Activity log error:', logError);
        }

        // Send notifications
        await createTaskNotifications(dependentTask, 'task_unlocked', completedTask.createdBy, {
          title: 'Task Unlocked!',
          message: `Task "${dependentTask.title}" is now available - all prerequisites completed!`
        });
      }
    }
  } catch (error) {
    console.error('Error unlocking dependent tasks:', error);
  }
};

// Debug workload route
router.get('/debug/workload/:memberId', authenticateToken, async (req, res) => {
  try {
    const { memberId } = req.params;
    
    const Task = mongoose.model('Task');
    
    const mainTasks = await Task.find({
      assignedTo: memberId,
      status: { $ne: 'completed' }
    }).select('title status progress assignedTo');

    const subtasks = await Task.aggregate([
      { $unwind: '$subtasks' },
      { 
        $match: { 
          'subtasks.assignedTo': mongoose.Types.ObjectId(memberId),
          'subtasks.status': { $ne: 'completed' }
        }
      },
      {
        $project: {
          title: '$subtasks.title',
          status: '$subtasks.status', 
          parentTask: '$title',
          priority: '$subtasks.priority'
        }
      }
    ]);

    const workloadCheck = await Task.checkMemberWorkload(memberId);

    res.json({
      memberId,
      workloadCheck,
      mainTasks: {
        count: mainTasks.length,
        tasks: mainTasks
      },
      subtasks: {
        count: subtasks.length,
        tasks: subtasks
      },
      totalActiveTasks: mainTasks.length + subtasks.length,
      note: "Only main tasks count toward the 10-task workload limit"
    });
  } catch (error) {
    console.error('Debug workload error:', error);
    res.status(500).json({ error: 'Debug failed' });
  }
});

// Move stats route BEFORE /:id to prevent conflicts
router.get('/stats/overview', authenticateToken, async (req, res) => {
  try {
    let filter = {};
    
    if (req.user.role === 'manager') {
      filter.managerId = req.user._id;
    } else if (req.user.role === 'member') {
      filter.assignedTo = req.user._id;
    }

    const totalTasks = await Task.countDocuments(filter);
    const completedTasks = await Task.countDocuments({ ...filter, status: 'completed' });
    const inProgressTasks = await Task.countDocuments({ ...filter, status: 'in-progress' });
    const todoTasks = await Task.countDocuments({ ...filter, status: 'todo' });
    
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    
    const overdueTasks = await Task.countDocuments({
      ...filter,
      dueDate: { $lt: today },
      status: { $ne: 'completed' }
    });

    const stats = {
      totalTasks,
      completedTasks,
      inProgressTasks,
      todoTasks,
      overdueTasks,
      completionRate: totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0
    };

    res.json(stats);
  } catch (error) {
    console.error('Get task stats error:', error);
    res.status(500).json({ error: 'Failed to fetch task statistics' });
  }
});

// Get tasks with enhanced filtering
router.get('/', authenticateToken, async (req, res) => {
  try {
    const { 
      page = 1, 
      limit = 50, 
      status, 
      priority, 
      search, 
      assignedTo,
      dueDateFrom,
      dueDateTo,
      overdue,
      tags
    } = req.query;
    
    let filter = {};
    
    if (req.user.role === 'admin') {
      // Admin can see all tasks
    } else if (req.user.role === 'manager') {
      filter.managerId = req.user._id;
    } else {
      filter.assignedTo = req.user._id;
    }

    // Apply filters
    if (status) filter.status = status;
    if (priority) filter.priority = priority;
    if (assignedTo) filter.assignedTo = assignedTo;
    if (tags) filter.tags = { $in: tags.split(',').map(tag => tag.trim()) };

    if (dueDateFrom || dueDateTo) {
      filter.dueDate = {};
      if (dueDateFrom) {
        const fromDate = new Date(dueDateFrom);
        fromDate.setHours(0, 0, 0, 0);
        filter.dueDate.$gte = fromDate;
      }
      if (dueDateTo) {
        const toDate = new Date(dueDateTo);
        toDate.setHours(23, 59, 59, 999);
        filter.dueDate.$lte = toDate;
      }
    }

    if (overdue === 'true') {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      filter.dueDate = { $lt: today };
      filter.status = { $ne: 'completed' };
    }

    if (search) {
      filter.$or = [
        { title: { $regex: search, $options: 'i' } },
        { description: { $regex: search, $options: 'i' } },
        { tags: { $regex: search, $options: 'i' } }
      ];
    }

    const tasks = await Task.find(filter)
      .populate('createdBy', 'name email')
      .populate('assignedTo', 'name email')
      .populate('managerId', 'name email')
      .populate('prerequisiteTasks', 'title status progress _id sequentialOrder')
      .populate('subtasks.assignedTo', 'name email')
      .sort({ sequentialOrder: 1, dueDate: 1, priority: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit);

    const total = await Task.countDocuments(filter);

    res.json({
      tasks,
      totalPages: Math.ceil(total / limit),
      currentPage: parseInt(page),
      total,
      filters: { status, priority, search, assignedTo, dueDateFrom, dueDateTo, overdue, tags }
    });
  } catch (error) {
    console.error('Get tasks error:', error);
    res.status(500).json({ error: 'Failed to fetch tasks' });
  }
});

// Get single task - FIXED: Handle undefined assignedTo
router.get('/:id', authenticateToken, async (req, res) => {
  try {
    const task = await Task.findById(req.params.id)
      .populate('createdBy', 'name email')
      .populate('assignedTo', 'name email')
      .populate('managerId', 'name email')
      .populate('prerequisiteTasks', 'title status progress _id sequentialOrder')
      .populate('subtasks.assignedTo', 'name email')
      .populate('subtasks.createdBy', 'name email');

    if (!task) {
      return res.status(404).json({ error: 'Task not found' });
    }

    // FIXED: Handle undefined assignedTo safely
    const canView = req.user.role === 'admin' || 
                    task.managerId?.toString() === req.user._id.toString() ||
                    (task.assignedTo && task.assignedTo.some(user => user._id.toString() === req.user._id.toString())) ||
                    task.createdBy.toString() === req.user._id.toString();
    
    if (!canView) {
      return res.status(403).json({ error: 'Not authorized to view this task' });
    }

    // Enhanced sequential task information
    if (task.isSequential) {
      const prerequisiteCheck = await checkPrerequisites(task._id, task.prerequisiteTasks);
      task.prerequisiteStatus = prerequisiteCheck;
      
      // Add dependent tasks information
      const dependentTasks = await Task.find({
        prerequisiteTasks: task._id,
        isSequential: true
      }).select('title status progress _id sequentialOrder');
      
      task.dependentTasks = dependentTasks;
    }

    res.json({ task });
  } catch (error) {
    console.error('Get task error:', error);
    res.status(500).json({ error: 'Failed to fetch task' });
  }
});

// Get all subtasks for a task - FIXED: Handle undefined assignedTo
router.get('/:id/subtasks', authenticateToken, async (req, res) => {
  try {
    const task = await Task.findById(req.params.id).select('subtasks title managerId assignedTo createdBy');
    
    if (!task) {
      return res.status(404).json({ error: 'Task not found' });
    }

    // FIXED: Handle undefined assignedTo safely
    const canView = req.user.role === 'admin' || 
                    task.managerId?.toString() === req.user._id.toString() ||
                    (task.assignedTo && task.assignedTo.some(id => id.toString() === req.user._id.toString())) ||
                    task.createdBy.toString() === req.user._id.toString();
    
    if (!canView) {
      return res.status(403).json({ error: 'Not authorized to view subtasks' });
    }

    const populatedTask = await Task.findById(req.params.id)
      .populate('subtasks.assignedTo', 'name email')
      .populate('subtasks.createdBy', 'name email');

    res.json({
      taskTitle: task.title,
      subtasks: populatedTask.subtasks || []
    });
  } catch (error) {
    console.error('Get subtasks error:', error);
    res.status(500).json({ error: 'Failed to fetch subtasks' });
  }
});

// Add subtask to a task - FIXED: NO workload check for subtasks
router.post('/:id/subtasks', authenticateToken, async (req, res) => {
  try {
    const {
      title,
      description,
      assignedTo,
      priority = 'medium',
      dueDate,
      estimatedHours = 0
    } = req.body;

    if (!title || !description || !assignedTo) {
      return res.status(400).json({ error: 'Title, description, and assignedTo are required for subtasks' });
    }

    const task = await Task.findById(req.params.id);
    
    if (!task) {
      return res.status(404).json({ error: 'Task not found' });
    }

    const canEdit = req.user.role === 'admin' || 
                    task.managerId?.toString() === req.user._id.toString();
    
    if (!canEdit) {
      return res.status(403).json({ error: 'Not authorized to add subtasks' });
    }

    // FIXED: NO workload check for subtasks - they don't count toward the 10-task limit
    // Only verify the assigned user exists and is authorized

    const assignedUser = await User.findById(assignedTo);
    if (!assignedUser) {
      return res.status(400).json({ error: 'Assigned user not found' });
    }

    if (req.user.role === 'manager' && assignedUser.managerId?.toString() !== req.user._id.toString()) {
      return res.status(400).json({ error: 'Can only assign subtasks to your team members' });
    }

    const subtask = {
      title: title.trim(),
      description: description.trim(),
      assignedTo: assignedTo,
      priority,
      dueDate: dueDate ? new Date(dueDate) : undefined,
      estimatedHours: parseFloat(estimatedHours) || 0,
      createdBy: req.user._id
    };

    task.subtasks.push(subtask);
    await task.save();

    const updatedTask = await Task.findById(task._id)
      .populate('subtasks.assignedTo', 'name email')
      .populate('subtasks.createdBy', 'name email');

    const newSubtask = updatedTask.subtasks[updatedTask.subtasks.length - 1];

    try {
      await new ActivityLog({
        userId: req.user._id,
        action: 'subtask_created',
        targetId: task._id,
        targetModel: 'Task',
        details: `Added subtask "${title}" to task: ${task.title}`,
        metadata: {
          subtaskId: newSubtask._id,
          assignedTo: assignedTo
        }
      }).save();
    } catch (logError) {
      console.error('Activity log error:', logError);
    }

    res.status(201).json({
      message: 'Subtask added successfully',
      subtask: newSubtask
    });
  } catch (error) {
    console.error('Add subtask error:', error);
    res.status(500).json({ error: 'Failed to add subtask: ' + error.message });
  }
});

// Update subtask - ENHANCED: Now triggers parent task progress update
router.put('/:taskId/subtasks/:subtaskId', authenticateToken, async (req, res) => {
  try {
    const { taskId, subtaskId } = req.params;
    const {
      title,
      description,
      status,
      priority,
      dueDate,
      estimatedHours
    } = req.body;

    const task = await Task.findById(taskId);
    
    if (!task) {
      return res.status(404).json({ error: 'Task not found' });
    }

    const subtask = task.subtasks.id(subtaskId);
    if (!subtask) {
      return res.status(404).json({ error: 'Subtask not found' });
    }

    const canUpdate = req.user.role === 'admin' || 
                      task.managerId?.toString() === req.user._id.toString() ||
                      subtask.assignedTo.toString() === req.user._id.toString();
    
    if (!canUpdate) {
      return res.status(403).json({ error: 'Not authorized to update this subtask' });
    }

    const oldStatus = subtask.status;

    if (title !== undefined) subtask.title = title.trim();
    if (description !== undefined) subtask.description = description.trim();
    if (priority !== undefined) subtask.priority = priority;
    if (dueDate !== undefined) subtask.dueDate = dueDate ? new Date(dueDate) : undefined;
    if (estimatedHours !== undefined) subtask.estimatedHours = parseFloat(estimatedHours) || 0;
    
    if (status !== undefined && status !== subtask.status) {
      subtask.status = status;
      if (status === 'completed') {
        subtask.completedAt = new Date();
      } else {
        subtask.completedAt = undefined;
      }
    }

    subtask.updatedAt = new Date();

    await task.save();

    // NEW: Trigger parent task progress update
    await task.updateProgressFromSubtasks();

    const updatedTask = await Task.findById(taskId)
      .populate('subtasks.assignedTo', 'name email')
      .populate('subtasks.createdBy', 'name email');

    const updatedSubtask = updatedTask.subtasks.id(subtaskId);

    if (oldStatus !== updatedSubtask.status) {
      try {
        await new ActivityLog({
          userId: req.user._id,
          action: 'subtask_status_changed',
          targetId: task._id,
          targetModel: 'Task',
          details: `Subtask "${subtask.title}" status changed from ${oldStatus} to ${updatedSubtask.status}`,
          metadata: {
            subtaskId: subtaskId,
            oldStatus,
            newStatus: updatedSubtask.status
          }
        }).save();
      } catch (logError) {
        console.error('Activity log error:', logError);
      }
    }

    // NEW: Check if parent task is now completed and unlock dependent tasks
    if (updatedTask.status === 'completed') {
      await unlockDependentTasks(updatedTask);
    }

    res.json({
      message: 'Subtask updated successfully',
      subtask: updatedSubtask,
      parentTaskProgress: updatedTask.progress,
      parentTaskStatus: updatedTask.status
    });
  } catch (error) {
    console.error('Update subtask error:', error);
    res.status(500).json({ error: 'Failed to update subtask: ' + error.message });
  }
});

// Delete subtask
router.delete('/:taskId/subtasks/:subtaskId', authenticateToken, async (req, res) => {
  try {
    const { taskId, subtaskId } = req.params;

    const task = await Task.findById(taskId);
    
    if (!task) {
      return res.status(404).json({ error: 'Task not found' });
    }

    const subtask = task.subtasks.id(subtaskId);
    if (!subtask) {
      return res.status(404).json({ error: 'Subtask not found' });
    }

    const canDelete = req.user.role === 'admin' || 
                      task.managerId?.toString() === req.user._id.toString();
    
    if (!canDelete) {
      return res.status(403).json({ error: 'Not authorized to delete this subtask' });
    }

    task.subtasks.pull(subtaskId);
    await task.save();

    // NEW: Update parent task progress after subtask deletion
    await task.updateProgressFromSubtasks();

    try {
      await new ActivityLog({
        userId: req.user._id,
        action: 'subtask_deleted',
        targetId: task._id,
        targetModel: 'Task',
        details: `Deleted subtask "${subtask.title}" from task: ${task.title}`,
        metadata: {
          subtaskId: subtaskId
        }
      }).save();
    } catch (logError) {
      console.error('Activity log error:', logError);
    }

    res.json({ message: 'Subtask deleted successfully' });
  } catch (error) {
    console.error('Delete subtask error:', error);
    res.status(500).json({ error: 'Failed to delete subtask' });
  }
});

// Get member workload
router.get('/members/:memberId/workload', authenticateToken, async (req, res) => {
  try {
    const { memberId } = req.params;

    const canView = req.user.role === 'admin' || 
                    req.user._id.toString() === memberId ||
                    (req.user.role === 'manager' && 
                     (await User.findById(memberId))?.managerId?.toString() === req.user._id.toString());
    
    if (!canView) {
      return res.status(403).json({ error: 'Not authorized to view this member workload' });
    }

    const workload = await Task.checkMemberWorkload(memberId);

    const mainTasks = await Task.find({
      assignedTo: memberId,
      status: { $ne: 'completed' }
    }).select('title status priority dueDate progress');

    const subtasks = await Task.aggregate([
      { $unwind: '$subtasks' },
      { 
        $match: { 
          'subtasks.assignedTo': mongoose.Types.ObjectId(memberId),
          'subtasks.status': { $ne: 'completed' }
        }
      },
      {
        $project: {
          title: '$subtasks.title',
          status: '$subtasks.status',
          priority: '$subtasks.priority',
          dueDate: '$subtasks.dueDate',
          parentTask: '$title'
        }
      }
    ]);

    res.json({
      workload,
      mainTasks,
      subtasks,
      summary: {
        totalMainTasks: mainTasks.length,
        totalSubtasks: subtasks.length,
        totalAssigned: workload.totalTasks
      }
    });
  } catch (error) {
    console.error('Get member workload error:', error);
    res.status(500).json({ error: 'Failed to fetch member workload' });
  }
});

// Upload attachment to task and optionally mark task complete
router.post('/:id/upload', authenticateToken, upload.single('file'), async (req, res) => {
  try {
    const taskId = req.params.id;
    const completeOnUpload = req.query.complete === 'true' || req.body.completeOnUpload === 'true';

    const task = await Task.findById(taskId);
    if (!task) return res.status(404).json({ error: 'Task not found' });

    // Authorization: allow manager, admin, or assigned member to upload
    const allowed = req.user.role === 'admin' || task.managerId?.toString() === req.user._id.toString() || (task.assignedTo || []).some(a => a.toString() === req.user._id.toString());
    if (!allowed) return res.status(403).json({ error: 'Not authorized to upload to this task' });

    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    const attachment = {
      filename: req.file.filename,
      originalName: req.file.originalname,
      path: req.file.path,
      uploadedBy: req.user._id,
      uploadedAt: new Date()
    };

    task.attachments = task.attachments || [];
    task.attachments.push(attachment);

    // If flag set, mark task as completed
    if (completeOnUpload) {
      task.status = 'completed';
      task.progress = 100;
      task.completedAt = new Date();
      // Unlock dependent tasks
      try {
        await task.unlockDependentTasks();
      } catch (err) {
        console.error('Error unlocking dependent tasks after upload completion:', err);
      }
    }

    await task.save();

    // Send notifications (best-effort)
    try {
      await createTaskNotifications(task, 'attachment_uploaded', req.user._id, {
        title: 'Attachment Uploaded',
        message: `${req.user.name || req.user.email} uploaded a file to task "${task.title}"`
      });
    } catch (err) {
      console.error('Notification error after upload:', err);
    }

    res.json({ message: 'File uploaded', attachment, task });
  } catch (error) {
    console.error('Upload to task error:', error);
    res.status(500).json({ error: 'Failed to upload file to task' });
  }
});

// Get comments with replies for a task
router.get('/:id/comments', authenticateToken, async (req, res) => {
  try {
    const task = await Task.findById(req.params.id);
    
    if (!task) {
      return res.status(404).json({ error: 'Task not found' });
    }

    // FIXED: Handle undefined assignedTo safely
    const canView = req.user.role === 'admin' || 
                    task.managerId?.toString() === req.user._id.toString() ||
                    (task.assignedTo && task.assignedTo.some(id => id.toString() === req.user._id.toString())) ||
                    task.createdBy.toString() === req.user._id.toString();
    
    if (!canView) {
      return res.status(403).json({ error: 'Not authorized to view comments' });
    }

    const commentsWithReplies = await Comment.getCommentsWithReplies(req.params.id);

    res.json({ comments: commentsWithReplies });
  } catch (error) {
    console.error('Get comments error:', error);
    res.status(500).json({ error: 'Failed to fetch comments' });
  }
});

// Add comment or reply to task
router.post('/:id/comments', authenticateToken, async (req, res) => {
  try {
    const { content, parentComment } = req.body;
    
    if (!content || !content.trim()) {
      return res.status(400).json({ error: 'Comment content is required' });
    }

    if (content.trim().length > 1000) {
      return res.status(400).json({ error: 'Comment cannot exceed 1000 characters' });
    }

    const task = await Task.findById(req.params.id);
    if (!task) {
      return res.status(404).json({ error: 'Task not found' });
    }

    // FIXED: Handle undefined assignedTo safely
    const canComment = req.user.role === 'admin' || 
                       task.managerId?.toString() === req.user._id.toString() ||
                       (task.assignedTo && task.assignedTo.some(id => id.toString() === req.user._id.toString())) ||
                       task.createdBy.toString() === req.user._id.toString();
    
    if (!canComment) {
      return res.status(403).json({ error: 'Not authorized to add comments' });
    }

    if (parentComment) {
      const parentExists = await Comment.findById(parentComment);
      if (!parentExists) {
        return res.status(404).json({ error: 'Parent comment not found' });
      }
      if (parentExists.taskId.toString() !== req.params.id) {
        return res.status(400).json({ error: 'Parent comment belongs to different task' });
      }
    }

    const comment = new Comment({
      content: content.trim(),
      author: req.user._id,
      taskId: req.params.id,
      parentComment: parentComment || null
    });

    await comment.save();
    await comment.populate('author', 'name email');

    try {
      await new ActivityLog({
        userId: req.user._id,
        action: parentComment ? 'comment_replied' : 'comment_added',
        targetId: comment._id,
        targetModel: 'Comment',
        details: parentComment 
          ? `Replied to comment on task: ${task.title}`
          : `Added comment to task: ${task.title}`
      }).save();
    } catch (logError) {
      console.error('Activity log error:', logError);
    }

    try {
      await createTaskNotifications(task, 'comment_added', req.user._id, {
        title: parentComment ? 'New Reply Added' : 'New Comment Added',
        message: parentComment 
          ? `${req.user.name} replied to a comment on task: ${task.title}`
          : `${req.user.name} added a comment to task: ${task.title}`
      });
    } catch (notificationError) {
      console.error('Notification error:', notificationError);
    }

    res.status(201).json({ 
      message: parentComment ? 'Reply added successfully' : 'Comment added successfully',
      comment 
    });
  } catch (error) {
    console.error('Add comment error:', error);
    res.status(500).json({ error: 'Failed to add comment' });
  }
});

// Update comment
router.put('/comments/:commentId', authenticateToken, async (req, res) => {
  try {
    const { content } = req.body;
    
    if (!content || !content.trim()) {
      return res.status(400).json({ error: 'Comment content is required' });
    }

    if (content.trim().length > 1000) {
      return res.status(400).json({ error: 'Comment cannot exceed 1000 characters' });
    }

    const comment = await Comment.findById(req.params.commentId);
    if (!comment) {
      return res.status(404).json({ error: 'Comment not found' });
    }

    const canEdit = req.user.role === 'admin' || 
                    comment.author.toString() === req.user._id.toString();
    
    if (!canEdit) {
      return res.status(403).json({ error: 'Not authorized to edit this comment' });
    }

    comment.content = content.trim();
    comment.isEdited = true;
    comment.editedAt = new Date();
    await comment.save();

    await comment.populate('author', 'name email');

    try {
      await new ActivityLog({
        userId: req.user._id,
        action: 'comment_edited',
        targetId: comment._id,
        targetModel: 'Comment',
        details: `Edited comment on task`
      }).save();
    } catch (logError) {
      console.error('Activity log error:', logError);
    }

    res.json({ 
      message: 'Comment updated successfully',
      comment 
    });
  } catch (error) {
    console.error('Update comment error:', error);
    res.status(500).json({ error: 'Failed to update comment' });
  }
});

// Delete comment
router.delete('/comments/:commentId', authenticateToken, async (req, res) => {
  try {
    const comment = await Comment.findById(req.params.commentId);
    if (!comment) {
      return res.status(404).json({ error: 'Comment not found' });
    }

    const canDelete = req.user.role === 'admin' || 
                      comment.author.toString() === req.user._id.toString();
    
    if (!canDelete) {
      return res.status(403).json({ error: 'Not authorized to delete this comment' });
    }

    await Comment.deleteMany({ parentComment: comment._id });
    
    await Comment.findByIdAndDelete(req.params.commentId);

    try {
      await new ActivityLog({
        userId: req.user._id,
        action: 'comment_deleted',
        targetId: comment._id,
        targetModel: 'Comment',
        details: `Deleted comment from task`
      }).save();
    } catch (logError) {
      console.error('Activity log error:', logError);
    }

    res.json({ message: 'Comment deleted successfully' });
  } catch (error) {
    console.error('Delete comment error:', error);
    res.status(500).json({ error: 'Failed to delete comment' });
  }
});

// Create task with enhanced validation and FIXED workload check
router.post('/', authenticateToken, async (req, res) => {
  try {
    if (!req.user.permissions?.canCreateTasks && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'You do not have permission to create tasks' });
    }

    const {
      title,
      description,
      priority = 'medium',
      dueDate,
      assignedTo = [],
      isSequential = false,
      prerequisiteTasks = [],
      estimatedHours = 0,
      tags = [],
      sequentialOrder = 1,
      generateInviteCode = false,
      subtasks = []
    } = req.body;

    if (!title || !description || !dueDate) {
      return res.status(400).json({ error: 'Title, description, and due date are required' });
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const taskDueDate = new Date(dueDate);
    taskDueDate.setHours(0, 0, 0, 0);
    
    if (taskDueDate < today) {
      return res.status(400).json({ error: 'Due date cannot be in the past' });
    }

    // FIXED: Better sequential task validation
    if (isSequential) {
      if (prerequisiteTasks.length === 0) {
        return res.status(400).json({ error: 'Sequential tasks must have at least one prerequisite task' });
      }

      // Validate that prerequisite tasks exist
      const prerequisites = await Task.find({
        _id: { $in: prerequisiteTasks }
      }).select('_id title isSequential sequentialOrder');

      if (prerequisites.length !== prerequisiteTasks.length) {
        return res.status(400).json({ error: 'One or more prerequisite tasks do not exist' });
      }

      // Check for circular dependencies
      for (const prereq of prerequisites) {
        if (prereq.prerequisiteTasks && prereq.prerequisiteTasks.includes(req.body._id)) {
          return res.status(400).json({ error: 'Circular dependency detected' });
        }
      }

      // Validate sequential order is unique
      const existingTaskWithOrder = await Task.findOne({
        isSequential: true,
        sequentialOrder: parseInt(sequentialOrder),
        _id: { $ne: req.body._id }
      });
      
      if (existingTaskWithOrder) {
        return res.status(400).json({ 
          error: `Sequential order ${sequentialOrder} is already assigned to task: ${existingTaskWithOrder.title}` 
        });
      }
    }

    // FIXED: Check workload for all assigned members - Only count main tasks
    if (assignedTo && assignedTo.length > 0) {
      for (const memberId of assignedTo) {
        const workloadCheck = await Task.checkMemberWorkload(memberId);
        if (!workloadCheck.canAssign) {
          const member = await User.findById(memberId);
          return res.status(400).json({ 
            error: `Work Overload for member ${member?.name || 'Unknown'}`,
            details: workloadCheck
          });
        }
      }
    }

    // FIXED: NO workload check for subtask assignees - subtasks don't count toward limit
    // Only verify assigned users exist and are authorized
    for (const subtask of subtasks) {
      if (subtask.assignedTo) {
        const assignedUser = await User.findById(subtask.assignedTo);
        if (!assignedUser) {
          return res.status(400).json({ 
            error: `Assigned user not found for subtask "${subtask.title}"`
          });
        }
        
        if (req.user.role === 'manager' && assignedUser.managerId?.toString() !== req.user._id.toString()) {
          return res.status(400).json({ 
            error: `Can only assign subtasks to your team members in subtask "${subtask.title}"`
          });
        }
      }
    }

    const taskData = {
      title,
      description,
      priority,
      dueDate: new Date(dueDate),
      createdBy: req.user._id,
      managerId: req.user.role === 'manager' ? req.user._id : req.user.managerId,
      assignedTo: assignedTo || [],
      isSequential,
      prerequisiteTasks: prerequisiteTasks || [],
      estimatedHours: estimatedHours || 0,
      sequentialOrder: isSequential ? parseInt(sequentialOrder) : 0,
      tags: Array.isArray(tags) ? tags : tags.split(',').map(tag => tag.trim()).filter(tag => tag),
      subtasks: subtasks.map(st => ({
        ...st,
        createdBy: req.user._id,
        dueDate: st.dueDate ? new Date(st.dueDate) : undefined,
        estimatedHours: parseFloat(st.estimatedHours) || 0
      }))
    };

    if (generateInviteCode) {
      let inviteCode;
      let isUnique = false;
      
      while (!isUnique) {
        inviteCode = Math.random().toString(36).substring(2, 6).toUpperCase() + 
                     Math.random().toString(36).substring(2, 6).toUpperCase();
        
        const existingTask = await Task.findOne({ inviteCode });
        if (!existingTask) {
          isUnique = true;
        }
      }
      
      taskData.inviteCode = inviteCode;
    }

    const task = new Task(taskData);
    await task.save();

    try {
      await new ActivityLog({
        userId: req.user._id,
        action: 'task_created',
        targetId: task._id,
        targetModel: 'Task',
        details: `Created task: ${title}${isSequential ? ' (Sequential)' : ''}${subtasks.length > 0 ? ` with ${subtasks.length} subtasks` : ''}`
      }).save();
    } catch (logError) {
      console.error('Activity log error:', logError);
    }

    const populatedTask = await Task.findById(task._id)
      .populate('createdBy', 'name email')
      .populate('assignedTo', 'name email')
      .populate('managerId', 'name email')
      .populate('prerequisiteTasks', 'title status progress _id sequentialOrder')
      .populate('subtasks.assignedTo', 'name email');

    if (assignedTo && assignedTo.length > 0) {
      await createTaskNotifications(populatedTask, 'task_assigned', req.user._id, {
        title: 'New Task Assigned',
        message: `You have been assigned to task: ${title}`
      });
    }

    res.status(201).json({
      message: 'Task created successfully',
      task: populatedTask
    });
  } catch (error) {
    console.error('Create task error:', error);
    
    // Handle specific mongoose validation errors
    if (error.name === 'ValidationError') {
      const errors = Object.values(error.errors).map(err => err.message);
      return res.status(400).json({ 
        error: 'Validation failed', 
        details: errors.join(', ') 
      });
    }
    
    // Handle duplicate sequential order
    if (error.code === 11000) {
      return res.status(400).json({ 
        error: 'Duplicate sequential order detected. Please choose a different order number.' 
      });
    }
    
    res.status(500).json({ error: 'Failed to create task: ' + error.message });
  }
});

// Update task with strict sequential validation - ENHANCED: Now unlocks dependent tasks
router.put('/:id', authenticateToken, async (req, res) => {
  try {
    const {
      title,
      description,
      priority,
      dueDate,
      assignedTo,
      isSequential,
      prerequisiteTasks,
      estimatedHours,
      tags,
      progress,
      status,
      subtasks
    } = req.body;

    const task = await Task.findById(req.params.id)
      .populate('prerequisiteTasks', 'title status progress _id');
    
    if (!task) {
      return res.status(404).json({ error: 'Task not found' });
    }

    const canUpdate = req.user.role === 'admin' || 
                      task.managerId?.toString() === req.user._id.toString() ||
                      (task.assignedTo && task.assignedTo.some(id => id.toString() === req.user._id.toString()));
    
    if (!canUpdate) {
      return res.status(403).json({ error: 'Not authorized to update this task' });
    }

    if (dueDate) {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const taskDueDate = new Date(dueDate);
      taskDueDate.setHours(0, 0, 0, 0);
      
      if (taskDueDate < today) {
        return res.status(400).json({ error: 'Due date cannot be in the past' });
      }
    }

    const validation = await validateSequentialConstraints(task, progress, status);
    if (!validation.isValid) {
      return res.status(400).json({ 
        error: validation.error,
        incompletePrerequisites: validation.incompletePrerequisites
      });
    }

    const oldStatus = task.status;
    const oldProgress = task.progress;
    const oldAssignees = task.assignedTo ? task.assignedTo.map(id => id.toString()) : [];

    if (progress !== undefined && task.status === 'completed' && progress < 100) {
      return res.status(400).json({ error: 'Cannot reduce progress of a completed task' });
    }

    // FIXED: Only check workload when updating assignedTo for MAIN tasks
    if (assignedTo !== undefined && req.user.role !== 'admin') {
      for (const memberId of assignedTo) {
        if (!oldAssignees.includes(memberId.toString())) {
          const workloadCheck = await Task.checkMemberWorkload(memberId);
          if (!workloadCheck.canAssign) {
            const member = await User.findById(memberId);
            return res.status(400).json({ 
              error: `Work Overload for member ${member?.name || 'Unknown'}`,
              details: workloadCheck
            });
          }
        }
      }
    }

    const updateFields = {};
    if (title !== undefined) updateFields.title = title;
    if (description !== undefined) updateFields.description = description;
    if (priority !== undefined) updateFields.priority = priority;
    if (dueDate !== undefined) updateFields.dueDate = new Date(dueDate);
    if (assignedTo !== undefined) updateFields.assignedTo = assignedTo;
    if (isSequential !== undefined) updateFields.isSequential = isSequential;
    if (prerequisiteTasks !== undefined) updateFields.prerequisiteTasks = prerequisiteTasks;
    if (estimatedHours !== undefined) updateFields.estimatedHours = estimatedHours;
    if (tags !== undefined) updateFields.tags = Array.isArray(tags) ? tags : tags.split(',').map(tag => tag.trim()).filter(tag => tag);
    
    if (subtasks !== undefined) {
      updateFields.subtasks = subtasks.map(st => ({
        ...st,
        dueDate: st.dueDate ? new Date(st.dueDate) : undefined,
        estimatedHours: parseFloat(st.estimatedHours) || 0
      }));
    }
    
    if (progress !== undefined) {
      const newProgress = Math.min(100, Math.max(0, progress));
      
      if (newProgress === 100) {
        updateFields.status = 'completed';
        updateFields.progress = 100;
        updateFields.completedAt = new Date();
      } else if (newProgress > 0 && task.status === 'todo') {
        updateFields.status = 'in-progress';
        updateFields.progress = newProgress;
        updateFields.completedAt = undefined;
      } else if (newProgress === 0 && task.status !== 'completed') {
        updateFields.status = 'todo';
        updateFields.progress = 0;
        updateFields.completedAt = undefined;
      } else {
        updateFields.progress = newProgress;
      }
    }

    if (status !== undefined && progress === undefined) {
      if (status === 'completed') {
        updateFields.status = 'completed';
        updateFields.progress = 100;
        updateFields.completedAt = new Date();
      } else if (status === 'in-progress' && task.status === 'todo') {
        updateFields.status = 'in-progress';
        updateFields.progress = Math.max(task.progress, 1);
      } else if (status === 'todo' && task.status !== 'completed') {
        updateFields.status = 'todo';
        updateFields.progress = 0;
        updateFields.completedAt = undefined;
      }
    }

    updateFields.updatedAt = new Date();

    const updatedTask = await Task.findByIdAndUpdate(
      req.params.id,
      updateFields,
      { new: true, runValidators: true }
    ).populate('createdBy assignedTo managerId', 'name email')
     .populate('prerequisiteTasks', 'title status progress _id')
     .populate('subtasks.assignedTo', 'name email');

    // NEW: If task is completed, unlock dependent tasks
    if (updatedTask.status === 'completed' && oldStatus !== 'completed') {
      await unlockDependentTasks(updatedTask);
    }

    if (oldStatus !== updatedTask.status) {
      try {
        await new ActivityLog({
          userId: req.user._id,
          action: 'task_status_changed',
          targetId: task._id,
          targetModel: 'Task',
          details: `Status changed from ${oldStatus} to ${updatedTask.status}`
        }).save();

        await createTaskNotifications(updatedTask, 'task_status_changed', req.user._id, {
          title: 'Task Status Changed',
          message: `Task "${updatedTask.title}" status changed to ${updatedTask.status}`
        });
      } catch (logError) {
        console.error('Activity log error:', logError);
      }
    }

    if (oldProgress !== updatedTask.progress) {
      try {
        await new ActivityLog({
          userId: req.user._id,
          action: 'task_progress_updated',
          targetId: task._id,
          targetModel: 'Task',
          details: `Progress updated from ${oldProgress}% to ${updatedTask.progress}%`
        }).save();
      } catch (logError) {
        console.error('Activity log error:', logError);
      }
    }

    if (assignedTo) {
      const newAssignees = assignedTo.filter(id => !oldAssignees.includes(id.toString()));
      if (newAssignees.length > 0) {
        await createTaskNotifications(updatedTask, 'task_assigned', req.user._id, {
          title: 'Task Assigned',
          message: `You have been assigned to task: ${updatedTask.title}`
        });
      }
    }

    res.json({
      message: 'Task updated successfully',
      task: updatedTask
    });
  } catch (error) {
    console.error('Update task error:', error);
    res.status(500).json({ error: 'Failed to update task: ' + error.message });
  }
});

// Update task progress with strict sequential validation - ENHANCED: Now unlocks dependent tasks
router.put('/:id/progress', authenticateToken, async (req, res) => {
  try {
    const { progress } = req.body;
    
    if (progress === undefined || progress < 0 || progress > 100) {
      return res.status(400).json({ error: 'Progress must be between 0 and 100' });
    }

    const task = await Task.findById(req.params.id)
      .populate('prerequisiteTasks', 'title status progress _id');
    
    if (!task) {
      return res.status(404).json({ error: 'Task not found' });
    }

    const canUpdate = req.user.role === 'admin' || 
                      task.managerId?.toString() === req.user._id.toString() ||
                      (task.assignedTo && task.assignedTo.some(id => id.toString() === req.user._id.toString()));
    
    if (!canUpdate) {
      return res.status(403).json({ error: 'Not authorized to update this task progress' });
    }

    if (task.status === 'completed' && progress < 100) {
      return res.status(400).json({ error: 'Cannot reduce progress of a completed task' });
    }

    const validation = await validateSequentialConstraints(task, progress, null);
    if (!validation.isValid) {
      console.log(`[Progress Update Blocked] Task ${task._id}: ${validation.error}`);
      return res.status(400).json({ 
        error: validation.error,
        incompletePrerequisites: validation.incompletePrerequisites
      });
    }

    const oldStatus = task.status;
    const oldProgress = task.progress;

    task.progress = progress;
    if (progress === 100) {
      task.status = 'completed';
      task.completedAt = new Date();
    } else if (progress > 0 && task.status === 'todo') {
      task.status = 'in-progress';
    } else if (progress === 0 && task.status !== 'completed') {
      task.status = 'todo';
      task.completedAt = undefined;
    }

    await task.save();

    // NEW: If task is completed, unlock dependent tasks
    if (task.status === 'completed' && oldStatus !== 'completed') {
      await unlockDependentTasks(task);
    }

    try {
      await new ActivityLog({
        userId: req.user._id,
        action: 'task_progress_updated',
        targetId: task._id,
        targetModel: 'Task',
        details: `Progress updated from ${oldProgress}% to ${progress}%`
      }).save();

      if (oldStatus !== task.status) {
        await new ActivityLog({
          userId: req.user._id,
          action: 'task_status_changed',
          targetId: task._id,
          targetModel: 'Task',
          details: `Status automatically changed from ${oldStatus} to ${task.status} due to progress update`
        }).save();

        const populatedTask = await Task.findById(task._id)
          .populate('assignedTo createdBy managerId', 'name email');
        
        await createTaskNotifications(populatedTask, 'task_status_changed', req.user._id, {
          title: 'Task Status Changed',
          message: `Task "${task.title}" status changed to ${task.status}`
        });
      }
    } catch (logError) {
      console.error('Activity log error:', logError);
    }

    const updatedTask = await Task.findById(task._id)
      .populate('createdBy assignedTo managerId', 'name email')
      .populate('prerequisiteTasks', 'title status progress _id')
      .populate('subtasks.assignedTo', 'name email');

    res.json({
      message: 'Task progress updated successfully',
      task: updatedTask
    });
  } catch (error) {
    console.error('Update progress error:', error);
    res.status(500).json({ error: 'Failed to update task progress: ' + error.message });
  }
});

// Delete task
router.delete('/:id', authenticateToken, async (req, res) => {
  try {
    const task = await Task.findById(req.params.id);
    
    if (!task) {
      return res.status(404).json({ error: 'Task not found' });
    }

    const canDelete = req.user.role === 'admin' || 
                      task.managerId?.toString() === req.user._id.toString() ||
                      (req.user.permissions?.canDeleteTasks && task.createdBy.toString() === req.user._id.toString());
    
    if (!canDelete) {
      return res.status(403).json({ error: 'Not authorized to delete this task' });
    }

    await Task.findByIdAndDelete(req.params.id);

    try {
      await new ActivityLog({
        userId: req.user._id,
        action: 'task_deleted',
        targetId: task._id,
        targetModel: 'Task',
        details: `Deleted task: ${task.title}`
      }).save();
    } catch (logError) {
      console.error('Activity log error:', logError);
    }

    res.json({ message: 'Task deleted successfully' });
  } catch (error) {
    console.error('Delete task error:', error);
    res.status(500).json({ error: 'Failed to delete task' });
  }
});

// File upload for tasks
router.post('/:id/upload', authenticateToken, upload.single('file'), async (req, res) => {
  try {
    const task = await Task.findById(req.params.id);
    
    if (!task) {
      return res.status(404).json({ error: 'Task not found' });
    }

    const canUpload = req.user.role === 'admin' || 
                      task.managerId?.toString() === req.user._id.toString() ||
                      (task.assignedTo && task.assignedTo.some(id => id.toString() === req.user._id.toString()));
    
    if (!canUpload) {
      return res.status(403).json({ error: 'Not authorized to upload files to this task' });
    }

    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    const fileInfo = {
      filename: req.file.filename,
      originalname: req.file.originalname,
      size: req.file.size,
      uploadedBy: req.user._id,
      uploadedAt: new Date()
    };

    task.attachments = task.attachments || [];
    task.attachments.push(fileInfo);
    await task.save();

    res.json({
      message: 'File uploaded successfully',
      file: fileInfo
    });
  } catch (error) {
    console.error('File upload error:', error);
    res.status(500).json({ error: 'Failed to upload file' });
  }
});

// Join task by invite code - COMPLETE FIXED VERSION
router.post('/join/:inviteCode', authenticateToken, async (req, res) => {
  try {
    const inviteCode = req.params.inviteCode.toUpperCase().trim();
    
    console.log('🔍 [JOIN TASK] Attempting to join with code:', inviteCode);
    console.log('🔍 [JOIN TASK] User:', req.user.name, 'ID:', req.user._id);
    
    // Case-insensitive search for invite code
    const task = await Task.findOne({ 
      inviteCode: { $regex: new RegExp(`^${inviteCode}$`, 'i') }
    }).populate('assignedTo', 'name email')
      .populate('managerId', 'name email')
      .populate('createdBy', 'name email');
    
    if (!task) {
      console.log('❌ [JOIN TASK] Task not found with code:', inviteCode);
      
      // Debug: Check if any task has this code
      const allTasks = await Task.find({ inviteCode: { $exists: true } }).select('inviteCode title');
      console.log('📋 [JOIN TASK] Available invite codes:', allTasks.map(t => t.inviteCode));
      
      return res.status(404).json({ 
        error: 'Invalid invite code. Please check the code and try again.' 
      });
    }

    console.log('✅ [JOIN TASK] Task found:', task.title, '| Code:', task.inviteCode);

    // Check if user is already assigned
    const isAlreadyAssigned = task.assignedTo && task.assignedTo.some(user => 
      user._id.toString() === req.user._id.toString()
    );
    
    if (isAlreadyAssigned) {
      console.log('⚠️ [JOIN TASK] User already assigned to task');
      return res.status(400).json({ 
        error: 'You are already assigned to this task' 
      });
    }

    // Check if member is under the same manager
    if (req.user.role === 'member') {
      const userManagerId = req.user.managerId?.toString();
      const taskManagerId = task.managerId?._id?.toString();
      
      console.log('👔 [JOIN TASK] User Manager:', userManagerId);
      console.log('👔 [JOIN TASK] Task Manager:', taskManagerId);
      
      if (userManagerId !== taskManagerId) {
        console.log('❌ [JOIN TASK] Manager mismatch');
        return res.status(403).json({ 
          error: 'This task is not available for your team' 
        });
      }
    }

    // Check sequential task constraints
    if (task.isSequential && task.prerequisiteTasks && task.prerequisiteTasks.length > 0) {
      console.log('🔒 [JOIN TASK] Checking sequential constraints...');
      const validation = await validateSequentialConstraints(task, null, null);
      
      if (!validation.isValid) {
        console.log('🔒 [JOIN TASK] Sequential constraints failed:', validation.error);
        return res.status(400).json({ 
          error: validation.error,
          incompletePrerequisites: validation.incompletePrerequisites 
        });
      }
    }

    // Check workload before allowing join
    console.log('⚖️ [JOIN TASK] Checking workload...');
    const workloadCheck = await Task.checkMemberWorkload(req.user._id);
    
    console.log('⚖️ [JOIN TASK] Workload check result:', workloadCheck);
    
    if (!workloadCheck.canAssign) {
      console.log('⚠️ [JOIN TASK] Work overload for user:', req.user.name);
      return res.status(400).json({ 
        error: 'Work Overload: Cannot join this task',
        details: workloadCheck
      });
    }

    // Add user to task
    console.log('✅ [JOIN TASK] Adding user to task...');
    task.assignedTo.push(req.user._id);
    await task.save();

    // Create activity log
    try {
      await new ActivityLog({
        userId: req.user._id,
        action: 'task_joined',
        targetId: task._id,
        targetModel: 'Task',
        details: `${req.user.name} joined task: ${task.title}`,
        metadata: {
          inviteCode: inviteCode,
          taskTitle: task.title
        }
      }).save();
      console.log('📝 [JOIN TASK] Activity logged');
    } catch (logError) {
      console.error('⚠️ [JOIN TASK] Activity log error:', logError.message);
    }

    // Send notification to task creator/manager
    try {
      await createTaskNotifications(task, 'task_joined', req.user._id, {
        title: 'Member Joined Task',
        message: `${req.user.name} joined task: ${task.title}`
      });
      console.log('📧 [JOIN TASK] Notification sent');
    } catch (notifError) {
      console.error('⚠️ [JOIN TASK] Notification error:', notifError.message);
    }

    // Get updated task with all populated fields
    const updatedTask = await Task.findById(task._id)
      .populate('createdBy assignedTo managerId', 'name email')
      .populate('prerequisiteTasks', 'title status progress _id sequentialOrder')
      .populate('subtasks.assignedTo', 'name email');

    console.log('✅ [JOIN TASK] Successfully joined task:', task.title);
    console.log('✅ [JOIN TASK] Assigned users:', updatedTask.assignedTo.map(u => u.name));

    res.json({
      message: 'Successfully joined task',
      task: updatedTask
    });
  } catch (error) {
    console.error('❌ [JOIN TASK] Error:', error);
    res.status(500).json({ 
      error: 'Failed to join task: ' + error.message 
    });
  }
});

// Prerequisite status endpoint - MOVED OUTSIDE join route
router.get('/:id/prerequisite-status', authenticateToken, async (req, res) => {
  try {
    const task = await Task.findById(req.params.id);
    if (!task) {
      return res.status(404).json({ error: 'Task not found' });
    }

    // Check completion status (same logic as frontend)
    const isCompleted = task.status === 'completed' || 
                       task.progress === 100 || 
                       (task.subtasks && task.subtasks.length > 0 && 
                        task.subtasks.every(st => st.status === 'completed'));

    res.json({
      _id: task._id,
      title: task.title,
      isCompleted,
      status: task.status,
      progress: task.progress,
      completedSubtasks: task.subtasks ? task.subtasks.filter(st => st.status === 'completed').length : 0,
      totalSubtasks: task.subtasks ? task.subtasks.length : 0
    });
  } catch (error) {
    console.error('Prerequisite status error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;