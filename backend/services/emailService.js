const nodemailer = require('nodemailer');

// Email transporter configuration
const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS
  }
});

// Function to send overdue email to task manager
const sendOverdueEmail = async (managerEmail, task) => {
  try {
    const mailOptions = {
      from: process.env.EMAIL_USER,
      to: managerEmail,
      subject: `🚨 Task Overdue: ${task.title}`,
      html: `
        <div style="font-family: Arial, sans-serif; padding: 20px;">
          <h2 style="color: #dc2626;">Task Overdue Notification</h2>
          <p><strong>Task Title:</strong> ${task.title}</p>
          <p><strong>Due Date:</strong> ${new Date(task.dueDate).toLocaleDateString()}</p>
          <p><strong>Current Status:</strong> ${task.status}</p>
          <p><strong>Progress:</strong> ${task.progress}%</p>
          ${task.assignedTo && task.assignedTo.length > 0 ? 
            `<p><strong>Assigned Team Members:</strong> ${task.assignedTo.map(user => user.name).join(', ')}</p>` : 
            ''}
          <p>Please review this task and take appropriate action.</p>
          <hr>
          <p style="color: #6b7280; font-size: 12px;">This is an automated notification from Task Management System</p>
        </div>
      `
    };

    await transporter.sendMail(mailOptions);
    console.log(`📧 Overdue email sent to manager for task: ${task.title}`);
  } catch (error) {
    console.error('❌ Failed to send overdue email:', error);
  }
};

module.exports = { sendOverdueEmail };