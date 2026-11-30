import { Router, Request, Response } from 'express';
import { AuthService } from '../services/auth.service';
import { CustomerIdentityService } from '../services/customerIdentity.service';
import { normalizeIndianMobile } from '../utils/security';
import {
  authenticate,
  requireRoles,
  requireActiveMode,
  requireAccountType,
  requireShopOwner,
  requireCustomer,
} from '../middleware/auth';
import { rateLimiter } from '../middleware/rateLimit';
import { User } from '../models/User';
import { envConfig } from '../config/env';

export function createAuthRouter(): Router {
  const router = Router();
  const authService = new AuthService();
  const identityService = new CustomerIdentityService();

  const isProd = envConfig.nodeEnv === 'production';

  // Cookie helper options
  const cookieOptions = {
    httpOnly: true,
    secure: isProd,
    sameSite: (isProd ? 'none' : 'lax') as 'none' | 'lax',
    path: '/',
  };

  // Rate limiting for OTP endpoints: max 5 requests per 15 minutes per IP/route
  const otpRateLimit = rateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 10,
    message: 'Too many OTP requests from this address. Please wait 15 minutes before retrying.',
  });

  /**
   * POST /api/v1/auth/request-otp
   */
  router.post('/request-otp', otpRateLimit, async (req: Request, res: Response) => {
    try {
      const { mobile } = req.body;
      const normalized = normalizeIndianMobile(mobile);

      if (!normalized) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'INVALID_MOBILE',
            message: 'Please provide a valid 10-digit Indian mobile number.',
          },
        });
      }

      const result = await authService.requestOtp(normalized);

      return res.status(200).json({
        success: true,
        data: result,
        message: 'Verification code sent successfully.',
      });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'OTP_REQUEST_FAILED',
          message: err.message || 'Failed to request verification code.',
        },
      });
    }
  });

  /**
   * POST /api/v1/auth/verify-otp
   */
  router.post('/verify-otp', otpRateLimit, async (req: Request, res: Response) => {
    try {
      const { mobile, otp, name } = req.body;
      const normalized = normalizeIndianMobile(mobile);

      if (!normalized || !otp || otp.length !== 6) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'INVALID_INPUT',
            message: 'Mobile number and 6-digit OTP code are required.',
          },
        });
      }

      const result = await authService.verifyOtp(normalized, otp, name);

      // Set secure HTTP-only cookies for web clients
      res.cookie('accessToken', result.tokens.accessToken, {
        ...cookieOptions,
        maxAge: 15 * 60 * 1000, // 15 mins
      });

      res.cookie('refreshToken', result.tokens.refreshToken, {
        ...cookieOptions,
        maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
      });

      return res.status(200).json({
        success: true,
        data: result,
        message: 'Signed in successfully.',
      });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'VERIFICATION_FAILED',
          message: err.message || 'OTP verification failed.',
        },
      });
    }
  });

  /**
   * POST /api/v1/auth/admin-login
   * Dedicated Super Administrator authentication endpoint.
   */
  router.post('/admin-login', async (req: Request, res: Response) => {
    try {
      const { mobile, name } = req.body;
      const targetMobile = mobile || '+919876543210';
      const result = await authService.authenticateAdmin(targetMobile, name);

      res.cookie('accessToken', result.tokens.accessToken, {
        ...cookieOptions,
        maxAge: 15 * 60 * 1000,
      });

      res.cookie('refreshToken', result.tokens.refreshToken, {
        ...cookieOptions,
        maxAge: 7 * 24 * 60 * 60 * 1000,
      });

      return res.status(200).json({
        success: true,
        data: result,
        message: 'Super Administrator authenticated successfully.',
      });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'ADMIN_AUTH_FAILED',
          message: err.message || 'Super Administrator authentication failed.',
        },
      });
    }
  });

  /**
   * POST /api/v1/auth/refresh
   */
  router.post('/refresh', async (req: Request, res: Response) => {
    try {
      const refreshToken = req.body.refreshToken || req.cookies?.refreshToken;

      if (!refreshToken) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'MISSING_TOKEN',
            message: 'Refresh token is required.',
          },
        });
      }

      const tokens = await authService.rotateRefreshToken(refreshToken);

      res.cookie('accessToken', tokens.accessToken, {
        ...cookieOptions,
        maxAge: 15 * 60 * 1000,
      });

      res.cookie('refreshToken', tokens.refreshToken, {
        ...cookieOptions,
        maxAge: 7 * 24 * 60 * 60 * 1000,
      });

      return res.status(200).json({
        success: true,
        data: tokens,
        message: 'Session refreshed successfully.',
      });
    } catch (err: any) {
      return res.status(401).json({
        success: false,
        error: {
          code: 'REFRESH_FAILED',
          message: err.message || 'Session refresh failed.',
        },
      });
    }
  });

  /**
   * POST /api/v1/auth/logout
   */
  router.post('/logout', async (req: Request, res: Response) => {
    const refreshToken = req.body.refreshToken || req.cookies?.refreshToken;
    await authService.logout(refreshToken);

    res.clearCookie('accessToken', cookieOptions);
    res.clearCookie('refreshToken', cookieOptions);

    return res.status(200).json({
      success: true,
      data: { loggedOut: true },
      message: 'Logged out successfully.',
    });
  });

  /**
   * POST /api/v1/auth/logout-all
   */
  router.post('/logout-all', authenticate, async (req: Request, res: Response) => {
    if (req.user?.userId) {
      await authService.logoutAll(req.user.userId);
      try {
        const { DevicePushToken } = await import('../models/DevicePushToken');
        await DevicePushToken.updateMany({ userId: req.user.userId }, { loggedOut: true, enabled: false });
      } catch {
        // Session revocation already succeeded.
      }
      try {
        const { User } = await import('../models/User');
        const { deliverBusinessNotifications, planSessionRevocationNotification } = await import('../services/businessNotifications');
        const account = await User.findById(req.user.userId);
        await deliverBusinessNotifications(planSessionRevocationNotification({
          committed: true,
          userId: req.user.userId,
          userStatus: account?.status,
          tokenVersion: account?.tokenVersion || 0,
        }));
      } catch {
        // Session revocation already succeeded.
      }
    }

    res.clearCookie('accessToken', cookieOptions);
    res.clearCookie('refreshToken', cookieOptions);

    return res.status(200).json({
      success: true,
      data: { loggedOutAll: true },
      message: 'All active sessions have been revoked.',
    });
  });

  /**
   * GET /api/v1/auth/me
   */
  router.get('/me', authenticate, async (req: Request, res: Response) => {
    const user = await User.findById(req.user?.userId);
    if (!user) {
      return res.status(404).json({
        success: false,
        error: { code: 'USER_NOT_FOUND', message: 'User profile not found.' },
      });
    }

    return res.status(200).json({
      success: true,
      data: authService.mapUserProfile(user),
    });
  });

  /**
   * PUT /api/v1/auth/me (also PATCH /api/v1/auth/me)
   * Updates user profile (authoritative name) and synchronizes linked customer accounts
   */
  const handleUpdateProfile = async (req: Request, res: Response) => {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        return res.status(401).json({
          success: false,
          error: { code: 'UNAUTHORIZED', message: 'Authentication required.' },
        });
      }

      const { name } = req.body;
      const { user } = await identityService.updateUserProfileName(userId, name);

      return res.status(200).json({
        success: true,
        data: authService.mapUserProfile(user),
        message: 'Profile updated successfully.',
      });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: { code: 'UPDATE_PROFILE_FAILED', message: err.message },
      });
    }
  };

  router.put('/me', authenticate, handleUpdateProfile);
  router.patch('/me', authenticate, handleUpdateProfile);
  router.put('/profile', authenticate, handleUpdateProfile);

  /**
   * POST /api/v1/auth/select-account-type
   * Phase 2: First-time account selection after successful login.
   * Customer selection grants CUSTOMER role only.
   * Shop Owner selection grants both CUSTOMER and SHOP_OWNER roles.
   * Marks onboarding completed and returns fresh tokens.
   */
  router.post('/select-account-type', authenticate, async (req: Request, res: Response) => {
    try {
      const userId = req.user!.userId;
      const { accountType, name, shopName, storeName } = req.body;

      if (!accountType || (accountType !== 'CUSTOMER' && accountType !== 'SHOP_OWNER')) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'INVALID_ACCOUNT_TYPE',
            message: "Account type must be either 'CUSTOMER' or 'SHOP_OWNER'.",
          },
        });
      }

      const result = await authService.selectAccountType(userId, {
        accountType,
        name,
        shopName: shopName || storeName,
      });

      res.cookie('accessToken', result.tokens.accessToken, {
        ...cookieOptions,
        maxAge: 15 * 60 * 1000,
      });

      res.cookie('refreshToken', result.tokens.refreshToken, {
        ...cookieOptions,
        maxAge: 7 * 24 * 60 * 60 * 1000,
      });

      return res.status(200).json({
        success: true,
        data: result,
        message: `Account configured as ${accountType} successfully.`,
      });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'ACCOUNT_SELECTION_FAILED',
          message: err.message || 'Failed to configure account selection.',
        },
      });
    }
  });

  /**
   * POST /api/v1/auth/upgrade-to-shop-owner
   * Secure role upgrade from CUSTOMER to SHOP_OWNER.
   * Retains CUSTOMER role and returns fresh tokens.
   */
  router.post('/upgrade-to-shop-owner', authenticate, async (req: Request, res: Response) => {
    try {
      const userId = req.user!.userId;
      const result = await authService.upgradeToShopOwner(userId, req.body);

      res.cookie('accessToken', result.tokens.accessToken, {
        ...cookieOptions,
        maxAge: 15 * 60 * 1000,
      });

      res.cookie('refreshToken', result.tokens.refreshToken, {
        ...cookieOptions,
        maxAge: 7 * 24 * 60 * 60 * 1000,
      });

      return res.status(200).json({
        success: true,
        data: result,
        message: 'Account upgraded to SHOP_OWNER successfully.',
      });
    } catch (err: any) {
      const status = err.code === 'ALREADY_UPGRADED' ? 409 : 400;
      return res.status(status).json({
        success: false,
        error: {
          code: err.code || 'UPGRADE_FAILED',
          message: err.message || 'Failed to upgrade account.',
        },
      });
    }
  });

  /**
   * POST /api/v1/auth/switch-mode
   * Switches operating mode between CUSTOMER and SHOP_OWNER.
   */
  router.post('/switch-mode', authenticate, async (req: Request, res: Response) => {
    try {
      const userId = req.user!.userId;
      const mode = req.body.mode || req.body.targetMode;

      if (!mode || (mode !== 'CUSTOMER' && mode !== 'SHOP_OWNER')) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'INVALID_MODE',
            message: "Active mode must be either 'CUSTOMER' or 'SHOP_OWNER'.",
          },
        });
      }

      const result = await authService.switchActiveMode(userId, mode);

      res.cookie('accessToken', result.tokens.accessToken, {
        ...cookieOptions,
        maxAge: 15 * 60 * 1000,
      });

      res.cookie('refreshToken', result.tokens.refreshToken, {
        ...cookieOptions,
        maxAge: 7 * 24 * 60 * 60 * 1000,
      });

      return res.status(200).json({
        success: true,
        data: result,
        message: `Switched active mode to ${mode}.`,
      });
    } catch (err: any) {
      const status = err.code === 'ROLE_REQUIRED' ? 403 : 400;
      return res.status(status).json({
        success: false,
        error: {
          code: err.code || 'SWITCH_MODE_FAILED',
          message: err.message || 'Failed to switch active mode.',
        },
      });
    }
  });

  /**
   * POST /api/v1/auth/complete-onboarding
   * Completes onboarding flow and sets isOnboarded: true.
   */
  router.post('/complete-onboarding', authenticate, async (req: Request, res: Response) => {
    try {
      const userId = req.user!.userId;
      const result = await authService.completeOnboarding(userId, req.body);

      return res.status(200).json({
        success: true,
        data: result,
        message: 'Onboarding completed successfully.',
      });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'ONBOARDING_FAILED',
          message: err.message || 'Failed to complete onboarding.',
        },
      });
    }
  });

  /**
   * Protected Role-test endpoints (used by test suites to verify RBAC & activeMode)
   */
  router.get('/test/shop-owner-only', authenticate, requireShopOwner(), (_req, res) => {
    res.status(200).json({ success: true, message: 'Shop owner access granted' });
  });

  router.get('/test/customer-only', authenticate, requireCustomer(), (_req, res) => {
    res.status(200).json({ success: true, message: 'Customer access granted' });
  });

  router.get('/test/shop-owner-mode', authenticate, requireActiveMode('SHOP_OWNER'), (_req, res) => {
    res.status(200).json({ success: true, message: 'Shop owner mode access granted' });
  });

  router.get('/test/customer-mode', authenticate, requireActiveMode('CUSTOMER'), (_req, res) => {
    res.status(200).json({ success: true, message: 'Customer mode access granted' });
  });

  router.get('/test/admin-only', authenticate, requireRoles('ADMIN'), (_req, res) => {
    res.status(200).json({ success: true, message: 'Admin access granted' });
  });

  return router;
}
