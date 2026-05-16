const express = require('express');
const router = express.Router();
const User = require('../models/User');
const bcrypt = require('bcrypt');
const { authenticateToken, authorizeRole } = require('../middleware/auth');

// Get all users (admin/manager only)
router.get('/', authenticateToken, async (req, res) => {
  try {
    const { role, page = 1, limit = 50 } = req.query;
   
    // Authorization check
    if (req.user.role !== 'admin' && req.user.role !== 'manager') {
      return res.status(403).json({ error: 'Access denied' });
    }
   
    let filter = { isActive: true }; // Only get active users by default
    if (role) filter.role = role;
   
    // Managers can only see their team members
    if (req.user.role === 'manager') {
      filter.$or = [
        { managerId: req.user._id },
        { _id: req.user._id }
      ];
    }

    const users = await User.find(filter)
      .select('-password')
      .populate('managerId', 'name email')
      .limit(limit * 1)
      .skip((page - 1) * limit)
      .sort({ createdAt: -1 });

    const total = await User.countDocuments(filter);

    res.json({
      users,
      totalPages: Math.ceil(total / limit),
      currentPage: parseInt(page),
      total
    });
  } catch (error) {
    console.error('Get users error:', error);
    res.status(500).json({ error: 'Failed to fetch users' });
  }
});

// Get team members for a manager
router.get('/team/:managerId', authenticateToken, async (req, res) => {
  try {
    const { managerId } = req.params;
   
    // Authorization check
    if (req.user.role !== 'admin' && req.user._id.toString() !== managerId) {
      return res.status(403).json({ error: 'Access denied' });
    }

    const teamMembers = await User.find({
      managerId: managerId,
      role: 'member',
      isActive: true
    }).select('-password');

    res.json({ teamMembers });
  } catch (error) {
    console.error('Get team members error:', error);
    res.status(500).json({ error: 'Failed to fetch team members' });
  }
});

// Create user - FIXED VERSION
router.post('/', authenticateToken, async (req, res) => {
  try {
    const { name, email, password, role } = req.body;

    console.log('📝 Creating user with data:', { name, email, role: role || 'member' });

    // Authorization check
    if (req.user.role !== 'admin' && req.user.role !== 'manager') {
      return res.status(403).json({ error: 'Access denied' });
    }

    // Managers can only create members
    if (req.user.role === 'manager' && role !== 'member') {
      return res.status(403).json({ error: 'Managers can only create members' });
    }

    // Validation
    if (!name || !email || !password) {
      return res.status(400).json({ error: 'Name, email, and password are required' });
    }

    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters long' });
    }

    // Check if user already exists
    const existingUser = await User.findOne({ email: email.toLowerCase().trim() });

    // If an existing user is found, allow managers to add them to their team
    if (existingUser) {
      // If requester is a manager, attach the existing user to the manager if not already
      if (req.user.role === 'manager') {
        // If already a member of this manager's team
        if (existingUser.managerId && existingUser.managerId.toString() === req.user._id.toString()) {
          return res.status(400).json({ error: 'User is already a member of your team' });
        }

        // Update existing user to be a member of this manager
        existingUser.managerId = req.user._id;
        existingUser.role = 'member';
        existingUser.isActive = true;
        await existingUser.save();

        const userResponse = existingUser.toObject();
        delete userResponse.password;

        return res.status(200).json({
          message: 'Existing user added to your team',
          user: userResponse
        });
      }

      // If requester is admin, reject creating duplicate and ask to use update endpoint
      return res.status(400).json({ error: 'User with this email already exists' });
    }

    // FIX: Hash password manually to ensure it works
    const saltRounds = 12;
    const hashedPassword = await bcrypt.hash(password, saltRounds);
    console.log('✅ Password hashed successfully');

    const userData = {
      name: name.trim(),
      email: email.toLowerCase().trim(),
      password: hashedPassword, // Use the hashed password
      role: role || 'member',
      isActive: true
    };

    // Set managerId for members
    if (userData.role === 'member') {
      userData.managerId = req.user.role === 'manager' ? req.user._id : req.body.managerId;
    }

    console.log('📦 User data to save:', { ...userData, password: '***HIDDEN***' });

    // Create and save user
    const user = new User(userData);
    await user.save();
    console.log('✅ User saved to database');

    const userResponse = user.toObject();
    delete userResponse.password;

    res.status(201).json({
      message: 'User created successfully',
      user: userResponse
    });
  } catch (error) {
    console.error('❌ Create user error:', error);
   
    // Handle specific errors
    if (error.name === 'ValidationError') {
      const errors = Object.values(error.errors).map(err => err.message);
      return res.status(400).json({
        error: 'Validation failed',
        details: errors.join(', ')
      });
    }
   
    if (error.code === 11000) {
      return res.status(400).json({ error: 'User with this email already exists' });
    }
   
    res.status(500).json({ error: 'Failed to create user: ' + error.message });
  }
});

// Update user profile
router.put('/profile', authenticateToken, async (req, res) => {
  try {
    const { name, currentPassword, newPassword } = req.body;

    // Validation
    if (!name) {
      return res.status(400).json({ error: 'Name is required' });
    }

    if (newPassword && newPassword.length < 6) {
      return res.status(400).json({ error: 'New password must be at least 6 characters long' });
    }

    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    const updateData = { name: name.trim() };

    // Handle password change
    if (newPassword) {
      if (!currentPassword) {
        return res.status(400).json({ error: 'Current password is required to change password' });
      }

      // Verify current password
      const isCurrentPasswordValid = await user.comparePassword(currentPassword);
      if (!isCurrentPasswordValid) {
        return res.status(400).json({ error: 'Current password is incorrect' });
      }

      // Hash new password
      const saltRounds = 12;
      updateData.password = await bcrypt.hash(newPassword, saltRounds);
    }

    updateData.updatedAt = new Date();

    // Update user
    Object.assign(user, updateData);
    await user.save();

    const updatedUser = await User.findById(req.user._id).select('-password');

    res.json({
      message: 'Profile updated successfully',
      user: updatedUser
    });
  } catch (error) {
    console.error('Update profile error:', error);
    res.status(500).json({ error: 'Failed to update profile: ' + error.message });
  }
});

// Update user (admin only)
router.put('/:id', authenticateToken, authorizeRole(['admin']), async (req, res) => {
  try {
    const { name, email, role, isActive } = req.body;

    const updateData = {};
    if (name !== undefined) updateData.name = name.trim();
    if (email !== undefined) updateData.email = email.toLowerCase().trim();
    if (role !== undefined) updateData.role = role;
    if (isActive !== undefined) updateData.isActive = isActive;
   
    updateData.updatedAt = new Date();

    const updatedUser = await User.findByIdAndUpdate(
      req.params.id,
      updateData,
      { new: true, runValidators: true }
    ).select('-password');

    if (!updatedUser) {
      return res.status(404).json({ error: 'User not found' });
    }

    res.json({
      message: 'User updated successfully',
      user: updatedUser
    });
  } catch (error) {
    console.error('Update user error:', error);
    res.status(500).json({ error: 'Failed to update user: ' + error.message });
  }
});

// Delete/Deactivate user
router.delete('/:id', authenticateToken, async (req, res) => {
  try {
    // Authorization check
    if (req.user.role !== 'admin' && req.user.role !== 'manager') {
      return res.status(403).json({ error: 'Access denied' });
    }

    const userToDelete = await User.findById(req.params.id);
    if (!userToDelete) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Managers can only delete their team members
    if (req.user.role === 'manager') {
      if (userToDelete.managerId?.toString() !== req.user._id.toString()) {
        return res.status(403).json({ error: 'You can only delete your team members' });
      }
    }

    // Don't allow deleting admins unless you're an admin
    if (userToDelete.role === 'admin' && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Cannot delete admin users' });
    }

    // Soft delete - deactivate instead of hard delete
    await User.findByIdAndUpdate(req.params.id, {
      isActive: false,
      updatedAt: new Date()
    });

    res.json({ message: 'User deactivated successfully' });
  } catch (error) {
    console.error('Delete user error:', error);
    res.status(500).json({ error: 'Failed to delete user' });
  }
});

// Get user statistics (admin only) - FIXED
router.get('/stats', authenticateToken, authorizeRole(['admin']), async (req, res) => {
  try {
    console.log('Getting user statistics...');
   
    // Use the static method from the User model
    const stats = await User.getUserStats();
   
    console.log('User stats retrieved:', stats);
   
    res.json(stats);
  } catch (error) {
    console.error('Get user stats error:', error);
    res.status(500).json({ error: 'Failed to fetch user statistics' });
  }
});

// Get current user profile
router.get('/profile', authenticateToken, async (req, res) => {
  try {
    const user = await User.findById(req.user._id)
      .select('-password')
      .populate('managerId', 'name email');

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    res.json({ user });
  } catch (error) {
    console.error('Get profile error:', error);
    res.status(500).json({ error: 'Failed to fetch profile' });
  }
});

module.exports = router;