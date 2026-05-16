import React, { useState, useEffect } from 'react';
import { tasksAPI } from '../../services/api';
import { useAuth } from '../../context/AuthContext';

const TaskComments = ({ taskId, onUpdate }) => {
  const { user } = useAuth();
  const [comments, setComments] = useState([]);
  const [newComment, setNewComment] = useState('');
  const [loading, setLoading] = useState(false);
  const [fetchingComments, setFetchingComments] = useState(true);
  const [error, setError] = useState('');
  const [editingComment, setEditingComment] = useState(null);
  const [editContent, setEditContent] = useState('');
  const [replyingTo, setReplyingTo] = useState(null);
  const [replyContent, setReplyContent] = useState('');

  useEffect(() => {
    fetchComments();
  }, [taskId]);

  const fetchComments = async () => {
    try {
      setFetchingComments(true);
      const response = await tasksAPI.getTaskComments(taskId);
      setComments(response.data.comments || []);
    } catch (error) {
      console.error('Failed to fetch comments:', error);
      setError('Failed to load comments');
    } finally {
      setFetchingComments(false);
    }
  };

  const handleAddComment = async (e) => {
    e.preventDefault();
    if (!newComment.trim()) return;

    try {
      setLoading(true);
      setError('');
      await tasksAPI.addComment(taskId, newComment.trim());
      setNewComment('');
      await fetchComments();
      if (onUpdate) onUpdate();
    } catch (error) {
      setError(error.response?.data?.error || 'Failed to add comment');
    } finally {
      setLoading(false);
    }
  };

  const handleAddReply = async (parentCommentId) => {
    if (!replyContent.trim()) return;

    try {
      setLoading(true);
      setError('');
      await tasksAPI.addComment(taskId, replyContent.trim(), parentCommentId);
      setReplyContent('');
      setReplyingTo(null);
      await fetchComments();
      if (onUpdate) onUpdate();
    } catch (error) {
      setError(error.response?.data?.error || 'Failed to add reply');
    } finally {
      setLoading(false);
    }
  };

  const handleEditComment = async (commentId) => {
    if (!editContent.trim()) return;

    try {
      setLoading(true);
      setError('');
      await tasksAPI.updateComment(commentId, editContent.trim());
      setEditingComment(null);
      setEditContent('');
      await fetchComments();
    } catch (error) {
      setError(error.response?.data?.error || 'Failed to update comment');
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteComment = async (commentId) => {
    if (!window.confirm('Are you sure you want to delete this comment? All replies will also be deleted.')) return;

    try {
      setLoading(true);
      setError('');
      await tasksAPI.deleteComment(commentId);
      await fetchComments();
    } catch (error) {
      setError(error.response?.data?.error || 'Failed to delete comment');
    } finally {
      setLoading(false);
    }
  };

  const startEditing = (comment) => {
    setEditingComment(comment._id);
    setEditContent(comment.content);
  };

  const cancelEditing = () => {
    setEditingComment(null);
    setEditContent('');
  };

  const startReplying = (comment) => {
    setReplyingTo(comment._id);
    setReplyContent('');
  };

  const cancelReplying = () => {
    setReplyingTo(null);
    setReplyContent('');
  };

  const formatDate = (date) => {
    return new Date(date).toLocaleString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  const getInitials = (name) => {
    return name
      ?.split(' ')
      .map(word => word[0])
      .join('')
      .toUpperCase()
      .slice(0, 2) || 'U';
  };

  const renderComment = (comment, isReply = false) => (
    <div key={comment._id} className={`flex items-start space-x-3 ${isReply ? 'ml-12 mt-3' : ''}`}>
      <div className="flex-shrink-0">
        <div className={`${isReply ? 'h-7 w-7' : 'h-8 w-8'} ${isReply ? 'bg-blue-50' : 'bg-gray-100'} rounded-full flex items-center justify-center`}>
          <span className={`${isReply ? 'text-blue-600 text-xs' : 'text-gray-600 text-sm'} font-medium`}>
            {getInitials(comment.author?.name)}
          </span>
        </div>
      </div>
      <div className="flex-1">
        <div className={`${isReply ? 'bg-blue-50 border-l-2 border-blue-300' : 'bg-gray-50'} rounded-lg p-3`}>
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center space-x-2 flex-wrap">
              <span className={`${isReply ? 'text-xs' : 'text-sm'} font-medium text-gray-900`}>
                {comment.author?.name || 'Unknown User'}
              </span>
              <span className="text-xs text-gray-500">
                {formatDate(comment.createdAt)}
              </span>
              {comment.isEdited && (
                <span className="text-xs text-gray-400">(edited)</span>
              )}
              {isReply && (
                <span className="text-xs bg-blue-100 text-blue-700 px-2 py-0.5 rounded-full">
                  Reply
                </span>
              )}
            </div>
            
            {/* Comment Actions */}
            {(comment.author?._id === user.id || user.role === 'admin') && (
              <div className="flex items-center space-x-2">
                {comment.author?._id === user.id && (
                  <button
                    onClick={() => startEditing(comment)}
                    disabled={loading}
                    className="text-xs text-blue-600 hover:text-blue-800 disabled:opacity-50"
                  >
                    Edit
                  </button>
                )}
                <button
                  onClick={() => handleDeleteComment(comment._id)}
                  disabled={loading}
                  className="text-xs text-red-600 hover:text-red-800 disabled:opacity-50"
                >
                  Delete
                </button>
              </div>
            )}
          </div>
          
          {/* Comment Content */}
          {editingComment === comment._id ? (
            <div className="space-y-2">
              <textarea
                value={editContent}
                onChange={(e) => setEditContent(e.target.value)}
                rows={2}
                className="w-full text-sm border-gray-300 rounded-md shadow-sm focus:ring-indigo-500 focus:border-indigo-500 resize-none"
                disabled={loading}
              />
              <div className="flex justify-between items-center">
                <span className="text-xs text-gray-500">
                  {editContent.length}/1000 characters
                </span>
                <div className="flex space-x-2">
                  <button
                    onClick={cancelEditing}
                    disabled={loading}
                    className="px-3 py-1 text-xs font-medium text-gray-700 bg-gray-100 rounded hover:bg-gray-200 disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={() => handleEditComment(comment._id)}
                    disabled={loading || !editContent.trim() || editContent.length > 1000}
                    className="px-3 py-1 text-xs font-medium text-white bg-indigo-600 rounded hover:bg-indigo-700 disabled:opacity-50"
                  >
                    {loading ? 'Saving...' : 'Save'}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <>
              <p className="text-sm text-gray-700 whitespace-pre-wrap">{comment.content}</p>
              
              {/* Reply Button - Only show for root comments */}
              {!isReply && (
                <button
                  onClick={() => startReplying(comment)}
                  disabled={loading}
                  className="mt-2 text-xs text-indigo-600 hover:text-indigo-800 disabled:opacity-50 flex items-center"
                >
                  <svg className="h-3 w-3 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6" />
                  </svg>
                  Reply
                </button>
              )}
            </>
          )}
        </div>

        {/* Reply Form */}
        {replyingTo === comment._id && (
          <div className="mt-3 ml-4 p-3 bg-blue-50 rounded-lg border border-blue-200">
            <div className="flex items-start space-x-2">
              <div className="flex-shrink-0">
                <div className="h-6 w-6 bg-indigo-100 rounded-full flex items-center justify-center">
                  <span className="text-indigo-600 text-xs font-medium">
                    {getInitials(user?.name)}
                  </span>
                </div>
              </div>
              <div className="flex-1">
                <textarea
                  value={replyContent}
                  onChange={(e) => setReplyContent(e.target.value)}
                  placeholder={`Reply to ${comment.author?.name}...`}
                  rows={2}
                  className="w-full text-sm border-gray-300 rounded-md shadow-sm focus:ring-indigo-500 focus:border-indigo-500 resize-none"
                  disabled={loading}
                  autoFocus
                />
                <div className="flex justify-between items-center mt-2">
                  <span className="text-xs text-gray-500">
                    {replyContent.length}/1000 characters
                  </span>
                  <div className="flex space-x-2">
                    <button
                      onClick={cancelReplying}
                      disabled={loading}
                      className="px-3 py-1 text-xs font-medium text-gray-700 bg-white border border-gray-300 rounded hover:bg-gray-50 disabled:opacity-50"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={() => handleAddReply(comment._id)}
                      disabled={loading || !replyContent.trim() || replyContent.length > 1000}
                      className="px-3 py-1 text-xs font-medium text-white bg-indigo-600 rounded hover:bg-indigo-700 disabled:opacity-50"
                    >
                      {loading ? 'Replying...' : 'Reply'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Render Replies */}
        {comment.replies && comment.replies.length > 0 && (
          <div className="mt-2 space-y-2">
            {comment.replies.map(reply => renderComment(reply, true))}
          </div>
        )}
      </div>
    </div>
  );

  if (fetchingComments) {
    return (
      <div className="mt-4 p-4 border-t border-gray-200">
        <div className="flex justify-center items-center h-20">
          <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-indigo-600"></div>
        </div>
      </div>
    );
  }

  return (
    <div className="mt-4 p-4 border-t border-gray-200">
      <h4 className="text-lg font-medium text-gray-900 mb-4 flex items-center">
        <svg className="h-5 w-5 mr-2 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
        </svg>
        Comments
      </h4>
      
      {error && (
        <div className="mb-4 bg-red-50 border border-red-200 rounded-md p-3">
          <p className="text-sm text-red-800">{error}</p>
          <button 
            onClick={() => setError('')}
            className="mt-1 text-xs text-red-600 hover:text-red-800"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Add Comment Form */}
      <form onSubmit={handleAddComment} className="mb-6">
        <div className="flex items-start space-x-3">
          <div className="flex-shrink-0">
            <div className="h-8 w-8 bg-indigo-100 rounded-full flex items-center justify-center">
              <span className="text-indigo-600 text-sm font-medium">
                {getInitials(user?.name)}
              </span>
            </div>
          </div>
          <div className="flex-1">
            <textarea
              value={newComment}
              onChange={(e) => setNewComment(e.target.value)}
              placeholder="Add a comment..."
              rows={3}
              className="w-full border-gray-300 rounded-md shadow-sm focus:ring-indigo-500 focus:border-indigo-500 resize-none"
              disabled={loading}
            />
            <div className="flex justify-between items-center mt-2">
              <span className="text-xs text-gray-500">
                {newComment.length}/1000 characters
              </span>
              <button
                type="submit"
                disabled={loading || !newComment.trim() || newComment.length > 1000}
                className="px-4 py-2 text-sm font-medium text-white bg-indigo-600 rounded-md hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {loading ? 'Adding...' : 'Add Comment'}
              </button>
            </div>
          </div>
        </div>
      </form>

      {/* Comments List */}
      <div className="space-y-4">
        {comments.length === 0 ? (
          <div className="text-center py-8">
            <svg className="mx-auto h-12 w-12 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
            </svg>
            <p className="mt-2 text-gray-500">No comments yet. Be the first to comment!</p>
          </div>
        ) : (
          comments.map((comment) => renderComment(comment))
        )}
      </div>
    </div>
  );
};

export default TaskComments;