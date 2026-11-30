import { Request, Response, NextFunction } from 'express';
import { verifyAccessToken, TokenPayload } from '../utils/security';
import { User, IUser } from '../models/User';
import {
  UserRole,
  AdminRole,
  AdminPermission,
  ROLE_DEFAULT_PERMISSIONS,
  AccountType,
  ActiveMode,
} from '@hisaab/contracts';

export interface AdminContext {
  adminRole: AdminRole;
  permissions: AdminPermission[];
  isSuperAdmin: boolean;
  department?: string;
  title?: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: TokenPayload;
      adminContext?: AdminContext;
    }
  }
}

/**
 * Calculates effective permissions for an administrator.
 * Super Admins automatically hold all permissions (*).
 * Other roles inherit role defaults plus any explicit custom permission grants.
 */
export function computeEffectiveAdminPermissions(user: IUser): {
  adminRole: AdminRole;
  permissions: AdminPermission[];
  isSuperAdmin: boolean;
} {
  // If user has roles: ['ADMIN'] but no explicit adminRole set, default to SUPER_ADMIN for backward compatibility
  const rawRole = user.adminRole || (user.roles?.includes('ADMIN') ? 'SUPER_ADMIN' : undefined);
  const adminRole: AdminRole = rawRole || 'AUDITOR';
  const isSuperAdmin = adminRole === 'SUPER_ADMIN';

  if (isSuperAdmin) {
    return {
      adminRole: 'SUPER_ADMIN',
      permissions: ROLE_DEFAULT_PERMISSIONS.SUPER_ADMIN,
      isSuperAdmin: true,
    };
  }

  const basePermissions = ROLE_DEFAULT_PERMISSIONS[adminRole] || [];
  const customPermissions = (user.adminPermissions || []) as AdminPermission[];
  const combined = Array.from(new Set([...basePermissions, ...customPermissions]));

  return {
    adminRole,
    permissions: combined,
    isSuperAdmin: false,
  };
}

/**
 * Middleware: Enforces valid Access JWT and checks account status & token version
 */
export async function authenticate(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  let token: string | undefined;

  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.split(' ')[1];
  } else if (req.cookies?.accessToken) {
    token = req.cookies.accessToken;
  }

  if (!token) {
    return res.status(401).json({
      success: false,
      error: {
        code: 'UNAUTHORIZED',
        message: 'Authentication token missing or invalid.',
      },
    });
  }

  const payload = verifyAccessToken(token);
  if (!payload) {
    return res.status(401).json({
      success: false,
      error: {
        code: 'TOKEN_EXPIRED',
        message: 'Your session has expired. Please sign in again.',
      },
    });
  }

  // Verify against database to catch immediate revocation or suspensions
  const user = await User.findById(payload.userId);
  if (!user || user.status !== 'ACTIVE') {
    return res.status(403).json({
      success: false,
      error: {
        code: 'ACCOUNT_SUSPENDED',
        message: 'Your account is inactive or suspended.',
      },
    });
  }

  // Catch logout-all immediate revocation via tokenVersion mismatch
  if (user.tokenVersion !== payload.tokenVersion) {
    return res.status(401).json({
      success: false,
      error: {
        code: 'SESSION_REVOKED',
        message: 'This session has been revoked. Please sign in again.',
      },
    });
  }

  req.user = {
    ...payload,
    roles: Array.from(new Set([...(user.roles || []), 'CUSTOMER' as UserRole])),
    accountType: user.accountType || (user.roles?.includes('SHOP_OWNER') ? 'SHOP_OWNER' : 'CUSTOMER'),
    activeMode: user.activeMode || (user.accountType === 'SHOP_OWNER' ? 'SHOP_OWNER' : 'CUSTOMER'),
  };

  // Resolve admin context if user possesses administrative roles
  if (user.roles?.includes('ADMIN') || user.adminRole) {
    const context = computeEffectiveAdminPermissions(user);
    req.adminContext = {
      ...context,
      department: user.adminDepartment,
      title: user.adminTitle,
    };
  }

  next();
}

/**
 * Middleware: Role-Based Access Control (RBAC)
 */
export function requireRoles(...allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        error: { code: 'UNAUTHORIZED', message: 'Authentication required' },
      });
    }

    const hasRole = req.user.roles.some((r) => allowedRoles.includes(r));
    if (!hasRole) {
      return res.status(403).json({
        success: false,
        error: {
          code: 'FORBIDDEN',
          message: 'You do not have permission to perform this action.',
        },
      });
    }

    next();
  };
}

/**
 * Middleware: Require active operating mode ('CUSTOMER' or 'SHOP_OWNER')
 */
export function requireActiveMode(requiredMode: ActiveMode) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        error: { code: 'UNAUTHORIZED', message: 'Authentication required' },
      });
    }

    const currentMode = req.user.activeMode || (req.user.roles.includes('SHOP_OWNER') ? 'SHOP_OWNER' : 'CUSTOMER');
    if (currentMode !== requiredMode) {
      return res.status(403).json({
        success: false,
        error: {
          code: 'MODE_MISMATCH',
          message: `This action requires active mode '${requiredMode}', but current mode is '${currentMode}'.`,
          currentMode,
          requiredMode,
        },
      });
    }

    next();
  };
}

/**
 * Middleware: Require account type
 */
export function requireAccountType(requiredType: AccountType) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        error: { code: 'UNAUTHORIZED', message: 'Authentication required' },
      });
    }

    const accountType = req.user.accountType || (req.user.roles.includes('SHOP_OWNER') ? 'SHOP_OWNER' : 'CUSTOMER');
    if (requiredType === 'SHOP_OWNER' && accountType !== 'SHOP_OWNER') {
      return res.status(403).json({
        success: false,
        error: {
          code: 'UPGRADE_REQUIRED',
          message: 'This feature requires a SHOP_OWNER account. Please upgrade your account.',
        },
      });
    }

    next();
  };
}

/**
 * Convenience helper: Requires SHOP_OWNER role
 */
export function requireShopOwner() {
  return requireRoles('SHOP_OWNER');
}

/**
 * Convenience helper: Requires CUSTOMER role (guaranteed for every active account)
 */
export function requireCustomer() {
  return requireRoles('CUSTOMER');
}

/**
 * Middleware: Granular Administrative Permission Enforcement
 * Validates that the administrator holds at least one of the specified permissions.
 * Super Admins automatically bypass granular permission checks.
 */
export function requirePermission(...requiredPermissions: AdminPermission[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        error: { code: 'UNAUTHORIZED', message: 'Authentication required' },
      });
    }

    if (!req.adminContext) {
      return res.status(403).json({
        success: false,
        error: {
          code: 'FORBIDDEN',
          message: 'Administrative privileges required.',
        },
      });
    }

    if (req.adminContext.isSuperAdmin) {
      return next();
    }

    const hasPermission = requiredPermissions.some((p) =>
      req.adminContext!.permissions.includes(p)
    );

    if (!hasPermission) {
      return res.status(403).json({
        success: false,
        error: {
          code: 'FORBIDDEN_PERMISSION',
          message: `Permission denied: Requires at least one of [${requiredPermissions.join(', ')}]`,
        },
      });
    }

    next();
  };
}

/**
 * Middleware: Strictly enforces Hitasoft Super Administrator role
 */
export function requireSuperAdmin() {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        error: { code: 'UNAUTHORIZED', message: 'Authentication required' },
      });
    }

    if (!req.adminContext?.isSuperAdmin) {
      return res.status(403).json({
        success: false,
        error: {
          code: 'SUPER_ADMIN_REQUIRED',
          message: 'Access restricted to Hitasoft Super Administrators only.',
        },
      });
    }

    next();
  };
}
