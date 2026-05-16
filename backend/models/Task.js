const mongoose = require('mongoose');

const subtaskSchema = new mongoose.Schema({
  title: {
    type: String,
    required: true,
    trim: true
  },
  description: {
    type: String,
    required: true
  },
  assignedTo: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  status: {
    type: String,
    enum: ['todo', 'in-progress', 'completed'],
    default: 'todo'
  },
  priority: {
    type: String,
    enum: ['high', 'medium', 'low'],
    default: 'medium'
  },
  dueDate: {
    type: Date
  },
  estimatedHours: {
    type: Number,
    default: 0
  },
  completedAt: {
    type: Date
  },
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  createdAt: {
    type: Date,
    default: Date.now
  },
  updatedAt: {
    type: Date,
    default: Date.now
  }
});

const taskSchema = new mongoose.Schema({
  title: { type: String, required: true },
  description: { type: String, required: true },
  priority: {
    type: String,
    enum: ['high', 'medium', 'low'],
    default: 'medium'
  },
  status: {
    type: String,
    enum: ['todo', 'in-progress', 'completed'],
    default: 'todo'
  },
  dueDate: { 
    type: Date, 
    required: true,
    validate: {
      validator: function(value) {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const dueDate = new Date(value);
        dueDate.setHours(0, 0, 0, 0);
        return dueDate >= today;
      },
      message: 'Due date cannot be in the past'
    }
  },
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  assignedTo: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  }],
  managerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  inviteCode: {
    type: String,
    unique: true,
    sparse: true
  },
  sequentialOrder: { 
    type: Number, 
    default: 0,
    validate: {
      validator: function(value) {
        if (this.isSequential) {
          return value > 0;
        }
        return true;
      },
      message: 'Sequential order must be greater than 0 for sequential tasks'
    }
  },
  prerequisiteTasks: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Task'
  }],
  progress: { 
    type: Number, 
    default: 0, 
    min: 0, 
    max: 100
  },
  subtasks: [subtaskSchema],
  hasSubtasks: {
    type: Boolean,
    default: false
  },
  attachments: [{
    filename: String,
    originalName: String,
    path: String,
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    uploadedAt: { type: Date, default: Date.now }
  }],
  isSequential: { 
    type: Boolean, 
    default: false 
  },
  completedAt: { type: Date },
  estimatedHours: { type: Number, default: 0 },
  actualHours: { type: Number, default: 0 },
  tags: [String],
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});

// Enhanced method to update progress based on subtasks
taskSchema.methods.updateProgressFromSubtasks = async function() {
  if (this.subtasks.length === 0) {
    return;
  }

  const completedSubtasks = this.subtasks.filter(subtask => 
    subtask.status === 'completed'
  ).length;

  const newProgress = Math.round((completedSubtasks / this.subtasks.length) * 100);
  
  const oldProgress = this.progress;
  const oldStatus = this.status;
  
  this.progress = newProgress;
  
  // Update status based on subtask completion
  if (newProgress === 100 && this.status !== 'completed') {
    this.status = 'completed';
    this.completedAt = new Date();
    console.log(`✅ Task "${this.title}" completed automatically - all subtasks done!`);
    
    // NEW: Unlock dependent tasks when task is completed via subtasks
    await this.unlockDependentTasks();
  } else if (newProgress > 0 && newProgress < 100 && this.status === 'todo') {
    this.status = 'in-progress';
    this.completedAt = undefined;
  } else if (newProgress === 0 && this.status !== 'completed') {
    this.status = 'todo';
    this.completedAt = undefined;
  }

  if (oldProgress !== newProgress || oldStatus !== this.status) {
    await this.save();
    console.log(`📊 Task "${this.title}" progress updated: ${oldProgress}% → ${newProgress}%, status: ${oldStatus} → ${this.status}`);
  }
};

// Enhanced method to check if task can be started (for sequential tasks)
taskSchema.methods.canStart = async function() {
  if (!this.isSequential || this.prerequisiteTasks.length === 0) {
    return { canStart: true, incompletePrereqs: [], prerequisites: [] };
  }
  
  try {
    const prerequisites = await mongoose.model('Task').find({
      _id: { $in: this.prerequisiteTasks }
    }).select('title status progress _id sequentialOrder');

    const incompletePrereqs = prerequisites.filter(prereq => prereq.status !== 'completed');
    
    console.log(`[Sequential Check] Task ${this.title} (Order: ${this.sequentialOrder}): ${incompletePrereqs.length} incomplete prerequisites out of ${prerequisites.length}`);
    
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

// NEW: Method to unlock dependent tasks
taskSchema.methods.unlockDependentTasks = async function() {
  try {
    // Find all tasks that have this task as a prerequisite
    const dependentTasks = await mongoose.model('Task').find({
      prerequisiteTasks: this._id,
      isSequential: true
    }).populate('prerequisiteTasks', 'title status progress _id');

    console.log(`🔓 Checking ${dependentTasks.length} dependent tasks for completed task "${this.title}"`);

    for (const dependentTask of dependentTasks) {
      const canStart = await dependentTask.canStart();
      
      if (canStart.canStart) {
        console.log(`✅ Task "${dependentTask.title}" is now unlocked! All prerequisites completed.`);
        
        // Create activity log for unlocking
        try {
          const ActivityLog = mongoose.model('ActivityLog');
          await new ActivityLog({
            userId: this.createdBy,
            action: 'task_unlocked',
            targetId: dependentTask._id,
            targetModel: 'Task',
            details: `Task "${dependentTask.title}" unlocked - all prerequisites completed`,
            metadata: {
              completedPrerequisite: this.title,
              dependentTask: dependentTask.title
            }
          }).save();
        } catch (logError) {
          console.error('Activity log error:', logError);
        }

        // Send notifications
        try {
          const Notification = mongoose.model('Notification');
          if (Notification.createTaskMemberNotification) {
            await Notification.createTaskMemberNotification(dependentTask, 'task_unlocked', this.createdBy, {
              title: 'Task Unlocked!',
              message: `Task "${dependentTask.title}" is now available - all prerequisites completed!`
            });
          }
        } catch (notificationError) {
          console.error('Notification error:', notificationError);
        }
      }
    }
  } catch (error) {
    console.error('Error unlocking dependent tasks:', error);
  }
};

// Enhanced pre-save middleware with better sequential validation
taskSchema.pre('save', async function(next) {
  try {
    if (this.isNew && !this.inviteCode) {
      let inviteCode;
      let isUnique = false;
      
      while (!isUnique) {
        inviteCode = Math.random().toString(36).substring(2, 6).toUpperCase() + 
                     Math.random().toString(36).substring(2, 6).toUpperCase();
        
        const existingTask = await this.constructor.findOne({ inviteCode });
        if (!existingTask) {
          isUnique = true;
        }
      }
      
      this.inviteCode = inviteCode;
    }
    
    this.updatedAt = new Date();
    
    this.hasSubtasks = this.subtasks.length > 0;

    // Enhanced sequential task validation
    if (this.isSequential && this.prerequisiteTasks.length > 0) {
      const isProgressModified = this.isModified('progress') || this.isModified('status');
      
      if (isProgressModified && (this.progress > 0 || this.status !== 'todo')) {
        const prerequisites = await this.constructor.find({
          _id: { $in: this.prerequisiteTasks }
        }).select('title status _id sequentialOrder');

        const incompletePrereqs = prerequisites.filter(prereq => prereq.status !== 'completed');
        
        if (incompletePrereqs.length > 0) {
          const incompleteNames = incompletePrereqs.map(p => `${p.title} (Order: ${p.sequentialOrder})`).join(', ');
          const error = new Error(`Cannot update this sequential task. Complete prerequisites first: ${incompleteNames}`);
          error.name = 'SequentialTaskError';
          error.incompletePrerequisites = incompletePrereqs;
          return next(error);
        }
      }

      // Validate sequential order
      if (this.isModified('sequentialOrder')) {
        const tasksWithSameOrder = await this.constructor.find({
          isSequential: true,
          sequentialOrder: this.sequentialOrder,
          _id: { $ne: this._id }
        });
        
        if (tasksWithSameOrder.length > 0) {
          return next(new Error(`Sequential order ${this.sequentialOrder} is already assigned to another task`));
        }
      }
    }
    
    // Enhanced subtask progress handling
    if (this.hasSubtasks && (this.isModified('progress') || this.isModified('status'))) {
      if (this.isModified('progress') && !this.isModified('status')) {
        const currentDoc = await this.constructor.findById(this._id);
        if (currentDoc) {
          this.progress = currentDoc.progress;
        }
      }
    }
    
    // Handle progress/status for tasks without subtasks
    if (!this.hasSubtasks && this.isModified('progress')) {
      if (this.progress === 100 && this.status !== 'completed') {
        this.status = 'completed';
        this.completedAt = new Date();
        console.log(`✅ Task "${this.title}" marked as completed (100% progress)`);
        
        // NEW: Unlock dependent tasks when task is completed
        await this.unlockDependentTasks();
      } else if (this.progress > 0 && this.progress < 100 && this.status === 'todo') {
        this.status = 'in-progress';
        this.completedAt = undefined;
      } else if (this.progress === 0 && this.status !== 'completed') {
        this.status = 'todo';
        this.completedAt = undefined;
      }
    }
    
    // Handle status changes for tasks without subtasks
    if (!this.hasSubtasks && this.isModified('status') && !this.isModified('progress')) {
      if (this.status === 'completed') {
        this.progress = 100;
        this.completedAt = new Date();
        console.log(`✅ Task "${this.title}" marked as completed (status change)`);
        
        // NEW: Unlock dependent tasks when task is completed
        await this.unlockDependentTasks();
      } else if (this.status === 'todo') {
        this.progress = 0;
        this.completedAt = undefined;
      } else if (this.status === 'in-progress' && this.progress === 0) {
        this.progress = 1;
      }
    }
    
    next();
  } catch (error) {
    next(error);
  }
});

// Enhanced search with due date filtering
taskSchema.statics.searchTasks = function(filter, options = {}) {
  const {
    search,
    status,
    priority,
    assignedTo,
    dueDateFrom,
    dueDateTo,
    overdue,
    tags
  } = options;
  
  let query = { ...filter };
  
  if (search) {
    query.$or = [
      { title: { $regex: search, $options: 'i' } },
      { description: { $regex: search, $options: 'i' } },
      { tags: { $regex: search, $options: 'i' } }
    ];
  }
  
  if (status) query.status = status;
  if (priority) query.priority = priority;
  if (assignedTo) query.assignedTo = assignedTo;
  
  if (dueDateFrom || dueDateTo) {
    query.dueDate = {};
    if (dueDateFrom) {
      const fromDate = new Date(dueDateFrom);
      fromDate.setHours(0, 0, 0, 0);
      query.dueDate.$gte = fromDate;
    }
    if (dueDateTo) {
      const toDate = new Date(dueDateTo);
      toDate.setHours(23, 59, 59, 999);
      query.dueDate.$lte = toDate;
    }
  }
  
  if (overdue === 'true') {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    query.dueDate = { $lt: today };
    query.status = { $ne: 'completed' };
  }
  
  if (tags) {
    const tagArray = Array.isArray(tags) ? tags : tags.split(',');
    query.tags = { $in: tagArray.map(tag => tag.trim()) };
  }
  
  return this.find(query)
    .populate('assignedTo createdBy managerId', 'name email')
    .populate('prerequisiteTasks', 'title status _id sequentialOrder')
    .sort({ sequentialOrder: 1, dueDate: 1, priority: -1 });
};

// Add this method to your Task model - place it with the other static methods
taskSchema.statics.checkMemberWorkload = async function(memberId) {
  try {
    // Count active tasks assigned to this member
    const activeTaskCount = await this.countDocuments({
      assignedTo: memberId,
      status: { $in: ['todo', 'in-progress'] }
    });

    const maxTasks = 10; // Maximum tasks per member
    const canAssign = activeTaskCount < maxTasks;
    
    return {
      canAssign,
      totalTasks: activeTaskCount,
      maxTasks,
      message: canAssign 
        ? `${activeTaskCount}/${maxTasks} tasks assigned` 
        : `Member has reached maximum task limit (${activeTaskCount}/${maxTasks})`
    };
  } catch (error) {
    console.error('Error checking member workload:', error);
    return {
      canAssign: true, // Fallback to allow assignment if there's an error
      totalTasks: 0,
      maxTasks: 10,
      message: 'Unable to check workload'
    };
  }
};

// Virtuals
taskSchema.virtual('isOverdue').get(function() {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const dueDate = new Date(this.dueDate);
  dueDate.setHours(0, 0, 0, 0);
  return dueDate < today && this.status !== 'completed';
});

taskSchema.virtual('daysRemaining').get(function() {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const dueDate = new Date(this.dueDate);
  dueDate.setHours(0, 0, 0, 0);
  const timeDiff = dueDate.getTime() - today.getTime();
  const daysDiff = Math.ceil(timeDiff / (1000 * 3600 * 24));
  return daysDiff;
});

// Indexes
taskSchema.index({ title: 'text', description: 'text', tags: 'text' });
taskSchema.index({ managerId: 1, status: 1 });
taskSchema.index({ assignedTo: 1 });
taskSchema.index({ dueDate: 1 });
taskSchema.index({ inviteCode: 1 }, { unique: true, sparse: true });
taskSchema.index({ createdAt: -1 });
taskSchema.index({ prerequisiteTasks: 1 });
taskSchema.index({ isSequential: 1 });
taskSchema.index({ sequentialOrder: 1 });
taskSchema.index({ 'subtasks.assignedTo': 1 });
taskSchema.index({ 'subtasks.status': 1 });

taskSchema.set('toJSON', { 
  virtuals: true,
  transform: function(doc, ret) {
    delete ret.__v;
    return ret;
  }
});

taskSchema.set('toObject', { virtuals: true });

module.exports = mongoose.model('Task', taskSchema);