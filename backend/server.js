const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const nodemailer = require('nodemailer');
require('dotenv').config();

const app = express();

// Create uploads directory if it doesn't exist
const uploadsDir = 'uploads';
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir);
}

// Middleware
app.use(cors({
  origin: ['http://localhost:3000', 'http://localhost:5173'], // Allow both common React dev ports
  credentials: true
}));
app.use(express.json());
app.use('/uploads', express.static('uploads'));

// Pre-load models to ensure they're available
const loadModels = () => {
  try {
    // Load User model first
    require('./models/User');
    console.log('✅ User model loaded');
    
    // Load other models if they exist
    try {
      require('./models/Task');
      console.log('✅ Task model loaded');
    } catch (error) {
      console.log('⚠️  Task model not found, skipping...');
    }
    
    // Add other models as needed
    try {
      require('./models/Comment');
      console.log('✅ Comment model loaded');
    } catch (error) {
      console.log('⚠️  Comment model not found, skipping...');
    }
    
    return true;
  } catch (error) {
    console.error('❌ Error loading models:', error.message);
    return false;
  }
};

// MongoDB Connection with proper error handling
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/taskmanager3';

mongoose.connect(MONGODB_URI, {
  useNewUrlParser: true,
  useUnifiedTopology: true,
})
.then(async () => {
  console.log('✅ Connected to MongoDB - taskmanager3');
  console.log('📍 Database:', mongoose.connection.db.databaseName);
  console.log('🔗 Connection string:', MONGODB_URI);
  
  // Load models first
  const modelsLoaded = loadModels();
  
  if (modelsLoaded) {
    // Create default admin AFTER models are loaded
    await createDefaultAdmin();
  } else {
    console.error('❌ Could not load models, skipping admin creation');
  }
})
.catch(err => {
  console.error('❌ MongoDB connection error:', err.message);
  console.error('🔧 Make sure MongoDB is running on:', MONGODB_URI);
  process.exit(1); // Exit if can't connect to database
});

// Monitor connection status
mongoose.connection.on('connected', () => {
  console.log('🔵 Mongoose connected to MongoDB');
});

mongoose.connection.on('error', (err) => {
  console.error('🔴 Mongoose connection error:', err);
});

mongoose.connection.on('disconnected', () => {
  console.log('🟡 Mongoose disconnected from MongoDB');
});

const createDefaultAdmin = async () => {
  try {
    // Get User model from mongoose models registry
    const User = mongoose.model('User');
    
    if (!User) {
      console.error('❌ User model not found in mongoose models');
      return;
    }
    
    console.log('🔍 Checking for existing admin...');
    
    const adminExists = await User.findOne({ role: 'admin' });
    if (!adminExists) {
      console.log('👤 Creating default admin...');
      
      const admin = new User({
        name: 'System Administrator',
        email: 'admin@taskmanager.com',
        password: 'Admin@123456',
        role: 'admin',
        isActive: true
      });
      
      await admin.save();
      console.log('✅ Default admin created successfully');
      console.log('📧 Email: admin@taskmanager.com');
      console.log('🔑 Password: Admin@123456');
    } else {
      console.log('👤 Admin account already exists');
      console.log('📧 Admin email:', adminExists.email);
    }
  } catch (error) {
    console.error('❌ Error creating admin:', error.message);
    
    // More detailed error logging
    if (error.name === 'ValidationError') {
      console.error('🔍 Validation errors:');
      Object.keys(error.errors).forEach(key => {
        console.error(`  - ${key}: ${error.errors[key].message}`);
      });
    }
    
    if (error.code === 11000) {
      console.error('🔍 Duplicate key error - admin might already exist with this email');
    }
  }
};

// File Upload Configuration
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, 'uploads/');
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, file.fieldname + '-' + uniqueSuffix + path.extname(file.originalname));
  }
});

const upload = multer({ 
  storage,
  limits: {
    fileSize: 10 * 1024 * 1024 // 10MB limit
  },
  fileFilter: (req, file, cb) => {
    // Allow common file types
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

// Email Configuration (optional - only if you have email credentials)
let transporter = null;
if (process.env.EMAIL_USER && process.env.EMAIL_PASS) {
  transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: process.env.EMAIL_USER,
      pass: process.env.EMAIL_PASS
    }
  });
  console.log('📧 Email service configured');
} else {
  console.log('📧 Email service not configured (EMAIL_USER and EMAIL_PASS not found in .env)');
}

// Health check endpoint (place before other routes)
app.get('/api/health', (req, res) => {
  const dbStatus = mongoose.connection.readyState;
  const dbStatusText = {
    0: 'Disconnected',
    1: 'Connected', 
    2: 'Connecting',
    3: 'Disconnecting'
  };

  res.json({ 
    status: 'OK', 
    timestamp: new Date().toISOString(),
    database: {
      status: dbStatusText[dbStatus] || 'Unknown',
      name: mongoose.connection.db?.databaseName || 'Not connected',
      host: mongoose.connection.host || 'Unknown'
    },
    server: 'Running',
    environment: process.env.NODE_ENV || 'development'
  });
});

// Database test endpoint
app.get('/api/test-db', async (req, res) => {
  try {
    const User = mongoose.model('User');
    const userCount = await User.countDocuments();
    
    let taskCount = 0;
    try {
      const Task = mongoose.model('Task');
      taskCount = await Task.countDocuments();
    } catch (error) {
      console.log('Task model not available for count');
    }
    
    res.json({
      message: 'Database connection successful',
      data: {
        users: userCount,
        tasks: taskCount,
        database: mongoose.connection.db.databaseName
      }
    });
  } catch (error) {
    res.status(500).json({
      error: 'Database test failed',
      details: error.message
    });
  }
});

// Routes
app.use('/api/auth', require('./routes/auth'));
app.use('/api/users', require('./routes/users'));
app.use('/api/tasks', require('./routes/tasks'));

// Check if comment routes exist before using them
try {
  app.use('/api/comments', require('./routes/comments'));
} catch (error) {
  console.log('⚠️  Comment routes not found, skipping...');
}

// File upload endpoint
app.post('/api/upload', upload.single('file'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No file uploaded' });
  }
  
  res.json({ 
    message: 'File uploaded successfully',
    filename: req.file.filename, 
    originalname: req.file.originalname,
    path: req.file.path,
    size: req.file.size,
    url: `/uploads/${req.file.filename}`
  });
});

// Email sending utility
app.post('/api/send-email', async (req, res) => {
  if (!transporter) {
    return res.status(503).json({ error: 'Email service not configured' });
  }
  
  const { to, subject, text } = req.body;
  
  if (!to || !subject || !text) {
    return res.status(400).json({ error: 'Missing required fields: to, subject, text' });
  }
  
  try {
    await transporter.sendMail({ 
      from: process.env.EMAIL_USER, 
      to, 
      subject, 
      text 
    });
    res.json({ message: 'Email sent successfully' });
  } catch (error) {
    console.error('Email sending error:', error);
    res.status(500).json({ error: 'Failed to send email' });
  }
});

// Error handling middleware
app.use((err, req, res, next) => {
  console.error('Server Error:', err.stack);
  
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ error: 'File too large. Maximum size is 10MB.' });
    }
  }
  
  res.status(500).json({ 
    error: 'Something went wrong!',
    message: process.env.NODE_ENV === 'development' ? err.message : 'Internal server error'
  });
});

// Handle 404 routes
app.use((req, res) => {
  res.status(404).json({ error: `Route ${req.originalUrl} not found` });
});

// Graceful shutdown
process.on('SIGINT', async () => {
  console.log('\n🛑 Shutting down server...');
  try {
    await mongoose.connection.close();
    console.log('✅ Database connection closed');
  } catch (error) {
    console.error('❌ Error closing database connection:', error);
  }
  process.exit(0);
});

process.on('SIGTERM', async () => {
  console.log('🛑 SIGTERM received, shutting down gracefully...');
  try {
    await mongoose.connection.close();
  } catch (error) {
    console.error('❌ Error during graceful shutdown:', error);
  }
  process.exit(0);
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT}`);
  console.log(`🏥 Health check: http://localhost:${PORT}/api/health`);
  console.log(`🗄️  Database test: http://localhost:${PORT}/api/test-db`);
  console.log(`📁 Uploads directory: ${path.resolve(uploadsDir)}`);
  console.log(`🌍 Environment: ${process.env.NODE_ENV || 'development'}`);
});

module.exports = app;