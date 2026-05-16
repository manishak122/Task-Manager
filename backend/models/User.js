const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema({
  name: { 
    type: String, 
    required: true,
    trim: true
  },
  email: { 
    type: String, 
    required: true, 
    unique: true,
    lowercase: true,
    trim: true
  },
  password: { 
    type: String, 
    required: true,
    minlength: 6
  },
  role: {
    type: String,
    enum: ['admin', 'manager', 'member'],
    default: 'member'
  },
  managerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  },
  permissions: {
    canCreateTasks: { type: Boolean, default: false },
    canManageTeam: { type: Boolean, default: false },
    canViewAnalytics: { type: Boolean, default: false },
    canManageRoles: { type: Boolean, default: false },
    canDeleteTasks: { type: Boolean, default: false }
  },
  isActive: { type: Boolean, default: true },
  lastLogin: { type: Date, default: null },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});

// UPDATED pre-save middleware - hash password AND set permissions
userSchema.pre('save', async function(next) {
  try {
    // Hash password if it's new or modified
    if (this.isModified('password')) {
      console.log('🔐 Hashing password...');
      const salt = await bcrypt.genSalt(10);
      this.password = await bcrypt.hash(this.password, salt);
    }

    // Set permissions based on role (only if role is modified or new)
    if (this.isModified('role') || this.isNew) {
      console.log(`🔧 Setting permissions for role: ${this.role}`);
      
      switch (this.role) {
        case 'admin':
          this.permissions = {
            canCreateTasks: true,
            canManageTeam: true,
            canViewAnalytics: true,
            canManageRoles: true,
            canDeleteTasks: true
          };
          break;
        case 'manager':
          this.permissions = {
            canCreateTasks: true,
            canManageTeam: true,
            canViewAnalytics: true,
            canManageRoles: false,
            canDeleteTasks: true
          };
          break;
        case 'member':
          this.permissions = {
            canCreateTasks: false,
            canManageTeam: false,
            canViewAnalytics: false,
            canManageRoles: false,
            canDeleteTasks: false
          };
          break;
      }
    }

    // Update updatedAt timestamp
    if (!this.isNew) {
      this.updatedAt = new Date();
    }

    next();
  } catch (error) {
    next(error);
  }
});

// Compare password method
userSchema.methods.comparePassword = async function(candidatePassword) {
  try {
    return await bcrypt.compare(candidatePassword, this.password);
  } catch (error) {
    throw new Error('Password comparison failed');
  }
};

// Get team members for managers
userSchema.methods.getTeamMembers = function() {
  return mongoose.model('User').find({ 
    managerId: this._id, 
    isActive: true 
  }).select('-password');
};

// Virtual for team count
userSchema.virtual('teamCount', {
  ref: 'User',
  localField: '_id',
  foreignField: 'managerId',
  count: true
});

// Static method to get user statistics
userSchema.statics.getUserStats = async function() {
  try {
    // Get total active users
    const totalUsers = await this.countDocuments({ isActive: true });
    
    // Get role distribution
    const roleDistribution = await this.aggregate([
      { $match: { isActive: true } },
      { $group: { _id: '$role', count: { $sum: 1 } } },
      { $project: { role: '$_id', count: 1, _id: 0 } }
    ]);

    // Convert role distribution to object
    const roleDistObj = {};
    roleDistribution.forEach(item => {
      roleDistObj[item.role] = item.count;
    });

    // Ensure all roles have a count (default to 0)
    const roles = ['admin', 'manager', 'member'];
    roles.forEach(role => {
      if (!roleDistObj[role]) {
        roleDistObj[role] = 0;
      }
    });

    // Get recent users (last 5)
    const recentUsers = await this.find({ isActive: true })
      .select('-password')
      .sort({ createdAt: -1 })
      .limit(5);

    return {
      totalUsers,
      roleDistribution: roleDistObj,
      recentUsers
    };
  } catch (error) {
    console.error('Error getting user stats:', error);
    throw error;
  }
};

// Ensure virtuals are included in JSON
userSchema.set('toJSON', { 
  virtuals: true,
  transform: function(doc, ret) {
    delete ret.password; // Never include password in JSON output
    delete ret.__v; // Remove version key
    return ret;
  }
});

userSchema.set('toObject', { 
  virtuals: true,
  transform: function(doc, ret) {
    delete ret.password; // Never include password in object output
    delete ret.__v; // Remove version key
    return ret;
  }
});

// Index for better performance
userSchema.index({ email: 1 });
userSchema.index({ role: 1 });
userSchema.index({ managerId: 1 });
userSchema.index({ isActive: 1 });
userSchema.index({ createdAt: -1 });

module.exports = mongoose.model('User', userSchema);