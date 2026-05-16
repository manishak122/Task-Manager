import { createContext, useContext, useReducer, useEffect } from "react"
import { authAPI } from "../services/api"

const AuthContext = createContext()

const initialState = {
  user: null,
  token: null,
  loading: true,
  error: null,
}

const authReducer = (state, action) => {
  switch (action.type) {
    case "LOGIN_SUCCESS":
      localStorage.setItem("token", action.payload.token)
      return {
        ...state,
        user: action.payload.user,
        token: action.payload.token,
        loading: false,
        error: null,
      }
    case "LOGOUT":
      localStorage.removeItem("token")
      return {
        ...state,
        user: null,
        token: null,
        loading: false,
        error: null,
      }
    case "SET_LOADING":
      return {
        ...state,
        loading: action.payload,
      }
    case "SET_ERROR":
      return {
        ...state,
        error: action.payload,
        loading: false,
      }
    case "CLEAR_ERROR":
      return {
        ...state,
        error: null,
      }
    case "UPDATE_USER":
      return {
        ...state,
        user: { ...state.user, ...action.payload },
      }
    case "AUTH_CHECK_COMPLETE":
      return {
        ...state,
        loading: false,
      }
    default:
      return state
  }
}

export const AuthProvider = ({ children }) => {
  const [state, dispatch] = useReducer(authReducer, initialState)

  // ✅ FIX: Listen for localStorage changes from other tabs
  useEffect(() => {
    const handleStorageChange = (e) => {
      // Only handle token changes
      if (e.key === 'token') {
        if (e.newValue === null) {
          // Token was removed in another tab - logout this tab too
          console.log('🔄 Token removed in another tab, logging out...')
          dispatch({ type: "LOGOUT" })
        } else if (e.oldValue === null && e.newValue) {
          // Token was added in another tab - re-authenticate
          console.log('🔄 Token added in another tab, re-authenticating...')
          checkAuthWithToken(e.newValue)
        }
      }
    }

    // Listen for storage events (fired when localStorage changes in OTHER tabs)
    window.addEventListener('storage', handleStorageChange)

    return () => {
      window.removeEventListener('storage', handleStorageChange)
    }
  }, [])

  // Helper function to check auth with a specific token
  const checkAuthWithToken = async (token) => {
    try {
      const response = await authAPI.getProfile()
      console.log('Token valid, user authenticated:', response.data.user?.email)
      
      dispatch({
        type: "LOGIN_SUCCESS",
        payload: {
          user: response.data.user,
          token,
        },
      })
    } catch (error) {
      console.log('Token invalid or expired:', error.message)
      localStorage.removeItem("token")
      dispatch({ type: "AUTH_CHECK_COMPLETE" })
    }
  }

  // Check if user is authenticated on app load
  useEffect(() => {
    const checkAuth = async () => {
      console.log('Checking authentication status...')
      
      const token = localStorage.getItem("token")
      
      if (!token) {
        console.log('No token found, user not authenticated')
        dispatch({ type: "AUTH_CHECK_COMPLETE" })
        return
      }

      console.log('Token found, verifying with server...')
      await checkAuthWithToken(token)
    }

    checkAuth()
  }, [])

  // Login function
  const login = async (email, password) => {
    console.log('Attempting login for:', email)
    
    dispatch({ type: "SET_LOADING", payload: true })
    dispatch({ type: "CLEAR_ERROR" })

    try {
      const response = await authAPI.login(email, password)
      console.log('Login successful for:', response.data.user?.email)
      
      dispatch({
        type: "LOGIN_SUCCESS",
        payload: response.data,
      })
      
      return { success: true }
    } catch (error) {
      console.log('Login failed:', error.message)
      
      const errorMessage = error.message || "Login failed"
      dispatch({
        type: "SET_ERROR",
        payload: errorMessage,
      })
      
      return { success: false, error: errorMessage }
    }
  }

  // Register function
  const register = async (userData) => {
    console.log('Attempting registration for:', userData.email)
    
    dispatch({ type: "SET_LOADING", payload: true })
    dispatch({ type: "CLEAR_ERROR" })

    try {
      const response = await authAPI.register(userData)
      console.log('Registration successful for:', response.data.user?.email)
      
      dispatch({
        type: "LOGIN_SUCCESS",
        payload: response.data,
      })
      
      return { success: true }
    } catch (error) {
      console.log('Registration failed:', error.message)
      
      const errorMessage = error.message || "Registration failed"
      dispatch({
        type: "SET_ERROR",
        payload: errorMessage,
      })
      
      return { success: false, error: errorMessage }
    }
  }

  // Logout function
  const logout = async () => {
    console.log('Logging out user...')
    
    dispatch({ type: "SET_LOADING", payload: true })
    
    try {
      // Call logout endpoint (optional - for server-side cleanup)
      await authAPI.logout()
    } catch (error) {
      // Don't block logout if server call fails
      console.error("Logout API call failed:", error)
    }
    
    // Always clear local state regardless of server response
    dispatch({ type: "LOGOUT" })
    console.log('User logged out successfully')
  }

  // Update user profile
  const updateProfile = async (userData) => {
    dispatch({ type: "SET_LOADING", payload: true })
    dispatch({ type: "CLEAR_ERROR" })
    
    try {
      const response = await authAPI.updateProfile(userData)
      
      dispatch({
        type: "UPDATE_USER",
        payload: response.data.user,
      })
      
      dispatch({ type: "SET_LOADING", payload: false })
      return { success: true }
    } catch (error) {
      const errorMessage = error.message || "Update failed"
      dispatch({
        type: "SET_ERROR",
        payload: errorMessage,
      })
      return { success: false, error: errorMessage }
    }
  }

  // Update user function (for external updates like from dashboard)
  const updateUser = (userData) => {
    console.log('Updating user data:', userData)
    dispatch({
      type: "UPDATE_USER",
      payload: userData,
    })
  }

  // Change password
  const changePassword = async (currentPassword, newPassword) => {
    dispatch({ type: "SET_LOADING", payload: true })
    dispatch({ type: "CLEAR_ERROR" })
    
    try {
      await authAPI.changePassword({
        currentPassword,
        newPassword,
      })
      
      dispatch({ type: "SET_LOADING", payload: false })
      return { success: true }
    } catch (error) {
      const errorMessage = error.message || "Password change failed"
      dispatch({
        type: "SET_ERROR",
        payload: errorMessage,
      })
      return { success: false, error: errorMessage }
    }
  }

  // Clear error function
  const clearError = () => {
    dispatch({ type: "CLEAR_ERROR" })
  }

  // Force logout (for error scenarios)
  const forceLogout = () => {
    console.log('Force logout triggered')
    localStorage.removeItem("token")
    dispatch({ type: "LOGOUT" })
  }

  const value = {
    // State
    user: state.user,
    token: state.token,
    loading: state.loading,
    error: state.error,
    
    // Actions
    login,
    register,
    logout,
    updateProfile,
    updateUser,
    changePassword,
    clearError,
    forceLogout,
    
    // Computed values
    isAuthenticated: !!state.user && !!state.token,
    isAdmin: state.user?.role === 'admin',
    isManager: state.user?.role === 'manager',
    isMember: state.user?.role === 'member',
    
    // User info
    userId: state.user?.id || state.user?._id,
    userRole: state.user?.role,
    userName: state.user?.name,
    userEmail: state.user?.email,
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export const useAuth = () => {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider")
  }
  return context
}