const mongoose = require('mongoose');

// Comment Schema with nested replies support
const commentSchema = new mongoose.Schema({
  content: {
    type: String,
    required: true,
    maxlength: 1000
  },
  author: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  taskId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Task',
    required: true
  },
  parentComment: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Comment',
    default: null
  },
  isEdited: {
    type: Boolean,
    default: false
  },
  editedAt: {
    type: Date,
    default: null
  },
  createdAt: {
    type: Date,
    default: Date.now
  }
});

// Virtual for getting replies to this comment
commentSchema.virtual('replies', {
  ref: 'Comment',
  localField: '_id',
  foreignField: 'parentComment'
});

// Static method to get comments with replies
commentSchema.statics.getCommentsWithReplies = async function(taskId) {
  // Get all root comments (comments without parent)
  const rootComments = await this.find({ 
    taskId, 
    parentComment: null 
  })
    .populate('author', 'name email')
    .sort({ createdAt: -1 });

  // Get all replies for this task
  const replies = await this.find({ 
    taskId, 
    parentComment: { $ne: null } 
  })
    .populate('author', 'name email')
    .populate('parentComment', '_id')
    .sort({ createdAt: 1 });

  // Organize replies under their parent comments
  const commentsWithReplies = rootComments.map(comment => {
    const commentObj = comment.toObject();
    commentObj.replies = replies.filter(
      reply => reply.parentComment._id.toString() === comment._id.toString()
    );
    return commentObj;
  });

  return commentsWithReplies;
};

// Activity Log Schema
const activityLogSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  action: {
    type: String,
    required: true,
    enum: [
      'task_created',
      'task_updated', 
      'task_status_changed',
      'task_progress_updated',
      'task_assigned',
      'task_completed',
      'task_deleted',
      'task_joined',
      'comment_added',
      'comment_edited',
      'comment_deleted',
      'comment_replied',
      'user_created',
      'user_updated',
      'user_deleted',
      // NEW: Subtask actions
      'subtask_created',
      'subtask_updated',
      'subtask_status_changed',
      'subtask_deleted'
    ]
  },
  targetId: {
    type: mongoose.Schema.Types.ObjectId,
    required: true
  },
  targetModel: {
    type: String,
    required: true,
    enum: ['Task', 'User', 'Comment', 'Subtask']
  },
  details: String,
  metadata: {
    type: Map,
    of: mongoose.Schema.Types.Mixed
  },
  createdAt: {
    type: Date,
    default: Date.now
  }
});

// Notification Schema
const notificationSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  type: {
    type: String,
    required: true,
    enum: [
      'task_assigned',
      'task_status_changed',
      'task_progress_updated',
      'task_completed',
      'task_overdue',
      'comment_added',
      'comment_reply',
      'team_member_joined',
      'system_notification',
      // NEW: Subtask notifications
      'subtask_assigned',
      'subtask_status_changed',
      'subtask_completed'
    ]
  },
  title: {
    type: String,
    required: true
  },
  message: {
    type: String,
    required: true
  },
  relatedId: {
    type: mongoose.Schema.Types.ObjectId
  },
  relatedModel: {
    type: String,
    enum: ['Task', 'User', 'Comment', 'Subtask']
  },
  isRead: {
    type: Boolean,
    default: false
  },
  readAt: Date,
  createdAt: {
    type: Date,
    default: Date.now
  }
});

// Index for performance
notificationSchema.index({ userId: 1, createdAt: -1 });
notificationSchema.index({ userId: 1, isRead: 1 });
activityLogSchema.index({ userId: 1, createdAt: -1 });
activityLogSchema.index({ targetId: 1, targetModel: 1 });
commentSchema.index({ taskId: 1, createdAt: -1 });
commentSchema.index({ taskId: 1, parentComment: 1 });

// Static method to create notifications for task members
notificationSchema.statics.createTaskMemberNotification = async function(task, type, excludeUserId, title, message) {
  try {
    const notifications = [];
    const recipientIds = new Set();
    
    // Add task assignees
    if (task.assignedTo && task.assignedTo.length > 0) {
      task.assignedTo.forEach(assignee => {
        if (assignee._id.toString() !== excludeUserId.toString()) {
          recipientIds.add(assignee._id.toString());
        }
      });
    }
    
    // Add task manager if different from excludeUserId
    if (task.managerId && task.managerId._id.toString() !== excludeUserId.toString()) {
      recipientIds.add(task.managerId._id.toString());
    }
    
    // Add task creator if different from excludeUserId and manager
    if (task.createdBy && 
        task.createdBy._id.toString() !== excludeUserId.toString() &&
        task.createdBy._id.toString() !== task.managerId._id.toString()) {
      recipientIds.add(task.createdBy._id.toString());
    }
    
    // Create notifications for all recipients
    for (const recipientId of recipientIds) {
      notifications.push({
        userId: recipientId,
        type,
        title,
        message,
        relatedId: task._id,
        relatedModel: 'Task'
      });
    }
    
    if (notifications.length > 0) {
      await this.insertMany(notifications);
    }
    
    return notifications;
  } catch (error) {
    console.error('Error creating task member notifications:', error);
    return [];
  }
};

// Instance method to mark notification as read
notificationSchema.methods.markAsRead = async function() {
  this.isRead = true;
  this.readAt = new Date();
  return this.save();
};

// Static method to mark multiple notifications as read
notificationSchema.statics.markMultipleAsRead = async function(userId, notificationIds) {
  return this.updateMany(
    { 
      userId, 
      _id: { $in: notificationIds },
      isRead: false 
    },
    { 
      isRead: true,
      readAt: new Date()
    }
  );
};

// Static method to get user notifications with pagination
notificationSchema.statics.getUserNotifications = async function(userId, options = {}) {
  const {
    page = 1,
    limit = 20,
    unreadOnly = false,
    type = null
  } = options;
  
  const filter = { userId };
  if (unreadOnly) filter.isRead = false;
  if (type) filter.type = type;
  
  const notifications = await this.find(filter)
    .populate('relatedId', 'title description')
    .sort({ createdAt: -1 })
    .limit(limit * 1)
    .skip((page - 1) * limit);
    
  const total = await this.countDocuments(filter);
  const unreadCount = await this.countDocuments({ userId, isRead: false });
  
  return {
    notifications,
    totalPages: Math.ceil(total / limit),
    currentPage: parseInt(page),
    total,
    unreadCount
  };
};

// Clean up old notifications (older than 30 days)
notificationSchema.statics.cleanup = async function() {
  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
  
  return this.deleteMany({
    createdAt: { $lt: thirtyDaysAgo },
    isRead: true
  });
};

// Enable virtuals in JSON
commentSchema.set('toJSON', { virtuals: true });
commentSchema.set('toObject', { virtuals: true });

const Comment = mongoose.model('Comment', commentSchema);
const ActivityLog = mongoose.model('ActivityLog', activityLogSchema);
const Notification = mongoose.model('Notification', notificationSchema);

module.exports = { Comment, ActivityLog, Notification };