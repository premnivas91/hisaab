import mongoose from 'mongoose';
import { Request } from 'express';
import { envConfig } from '../config/env';
import { SecurityEvent, SecurityEventType, SecuritySeverity } from '../models/SecurityEvent';
import { AuditLog } from '../models/AuditLog';

interface SlidingCounter {
  count: number;
  resetAt: number;
}

interface SoftBlockRecord {
  blockedUntil: number;
  reason: string;
}

/**
 * Masks a phone number so raw PII is never stored in security logs.
 */
export function maskPhoneForSecurityLog(phone?: string): string | undefined {
  if (!phone || typeof phone !== 'string') return undefined;
  const trimmed = phone.trim();
  if (trimmed.length <= 4) return '****';
  return `${trimmed.slice(0, 4)}****${trimmed.slice(-2)}`;
}

/**
 * Extracts client IP safely using Express's `trust proxy` configuration.
 * Only honors `CF-Connecting-IP` when `CLOUDFLARE_ENABLED=true`.
 */
export function getClientIp(req: Request): string {
  if (envConfig.cloudflareEnabled) {
    const cfIp = req.headers['cf-connecting-ip'];
    if (typeof cfIp === 'string' && cfIp.trim()) {
      return cfIp.trim();
    }
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

class SecurityMonitorService {
  private counters = new Map<string, SlidingCounter>();
  private softBlocks = new Map<string, SoftBlockRecord>();

  constructor() {
    setInterval(() => {
      const now = Date.now();
      for (const [k, v] of this.counters.entries()) {
        if (now > v.resetAt) this.counters.delete(k);
      }
      for (const [k, v] of this.softBlocks.entries()) {
        if (now > v.blockedUntil) this.softBlocks.delete(k);
      }
    }, 5 * 60_000).unref();
  }

  private incrementCounter(key: string, windowMs: number): number {
    const now = Date.now();
    const existing = this.counters.get(key);
    if (!existing || now > existing.resetAt) {
      this.counters.set(key, { count: 1, resetAt: now + windowMs });
      return 1;
    }
    existing.count += 1;
    return existing.count;
  }

  isIpSoftBlocked(ip: string): { blocked: boolean; retryAfterSeconds?: number; reason?: string } {
    if (!ip || ip === 'unknown') return { blocked: false };
    const record = this.softBlocks.get(ip);
    if (!record) return { blocked: false };
    const now = Date.now();
    if (now >= record.blockedUntil) {
      this.softBlocks.delete(ip);
      return { blocked: false };
    }
    return {
      blocked: true,
      retryAfterSeconds: Math.ceil((record.blockedUntil - now) / 1000),
      reason: record.reason,
    };
  }

  applySoftBlock(ip: string, reason: string, durationMs = envConfig.abuseDetection.softBlockDurationMs): void {
    if (!ip || ip === 'unknown') return;
    this.softBlocks.set(ip, {
      blockedUntil: Date.now() + durationMs,
      reason,
    });
  }

  unblockIp(ip: string): boolean {
    return this.softBlocks.delete(ip);
  }

  /**
   * Returns true when an IP has accumulated suspicious activity (used for progressive Turnstile challenges).
   */
  isSuspiciousIp(ip: string): boolean {
    if (this.isIpSoftBlocked(ip).blocked) return true;
    const pinFails = this.counters.get(`pin_fail:${ip}`)?.count || 0;
    const otpHits = this.counters.get(`otp:${ip}`)?.count || 0;
    const searchHits = this.counters.get(`search:${ip}`)?.count || 0;
    const regHits = this.counters.get(`reg:${ip}`)?.count || 0;
    return (
      pinFails >= Math.max(3, Math.floor(envConfig.abuseDetection.pinFailThreshold / 2)) ||
      otpHits >= Math.max(3, Math.floor(envConfig.abuseDetection.otpAbuseThreshold / 2)) ||
      searchHits >= Math.max(10, Math.floor(envConfig.abuseDetection.searchAbuseThreshold / 2)) ||
      regHits >= Math.max(2, Math.floor(envConfig.abuseDetection.registrationAbuseThreshold / 2))
    );
  }

  async recordEvent(params: {
    type: SecurityEventType;
    severity: SecuritySeverity;
    ip: string;
    userId?: string;
    mobile?: string;
    path?: string;
    method?: string;
    userAgent?: string;
    blocked?: boolean;
    details?: Record<string, unknown>;
  }): Promise<void> {
    try {
      if (mongoose.connection.readyState === 1) {
        await SecurityEvent.create({
          type: params.type,
          severity: params.severity,
          ip: params.ip || 'unknown',
          userId: params.userId && mongoose.Types.ObjectId.isValid(params.userId)
            ? new mongoose.Types.ObjectId(params.userId)
            : undefined,
          mobileMasked: maskPhoneForSecurityLog(params.mobile),
          path: params.path?.slice(0, 200),
          method: params.method?.slice(0, 16),
          userAgent: params.userAgent?.slice(0, 256),
          blocked: Boolean(params.blocked),
          details: params.details,
        });
      }
    } catch {
      // Never throw from security telemetry
    }

    if (params.severity === 'CRITICAL' || params.severity === 'HIGH') {
      console.warn(
        `[SecurityAlert][${params.severity}] ${params.type} ip=${params.ip} path=${params.path || '-'}`
      );
      if (params.severity === 'CRITICAL' && envConfig.securityAlertWebhookUrl) {
        this.dispatchWebhookAlert(params).catch(() => {});
      }
    }
  }

  private async dispatchWebhookAlert(params: {
    type: SecurityEventType;
    severity: SecuritySeverity;
    ip: string;
    path?: string;
  }): Promise<void> {
    if (!envConfig.securityAlertWebhookUrl) return;
    await fetch(envConfig.securityAlertWebhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        service: 'hisaab-api',
        environment: envConfig.nodeEnv,
        type: params.type,
        severity: params.severity,
        ip: params.ip,
        path: params.path,
        timestamp: new Date().toISOString(),
      }),
    });
  }

  async trackPinFailure(req: Request, mobile?: string): Promise<void> {
    const ip = getClientIp(req);
    const count = this.incrementCounter(`pin_fail:${ip}`, 15 * 60_000);
    const isAbuse = count >= envConfig.abuseDetection.pinFailThreshold;
    if (isAbuse) {
      this.applySoftBlock(ip, 'Excessive failed PIN attempts');
    }
    await this.recordEvent({
      type: 'PIN_BRUTE_FORCE',
      severity: isAbuse ? 'HIGH' : 'LOW',
      ip,
      mobile,
      path: req.originalUrl,
      method: req.method,
      userAgent: req.get('user-agent'),
      blocked: isAbuse,
      details: { attemptCountInWindow: count },
    });
  }

  async trackOtpActivity(req: Request, mobile?: string): Promise<void> {
    const ip = getClientIp(req);
    const count = this.incrementCounter(`otp:${ip}`, 15 * 60_000);
    if (count >= envConfig.abuseDetection.otpAbuseThreshold) {
      this.applySoftBlock(ip, 'Excessive OTP requests');
      await this.recordEvent({
        type: 'OTP_ABUSE',
        severity: 'HIGH',
        ip,
        mobile,
        path: req.originalUrl,
        method: req.method,
        userAgent: req.get('user-agent'),
        blocked: true,
        details: { otpRequestsInWindow: count },
      });
    }
  }

  async trackMobileSearch(req: Request, userId?: string): Promise<void> {
    const ip = getClientIp(req);
    const count = this.incrementCounter(`search:${userId || ip}`, 15 * 60_000);
    if (count >= envConfig.abuseDetection.searchAbuseThreshold) {
      await this.recordEvent({
        type: 'MOBILE_ENUMERATION',
        severity: 'HIGH',
        ip,
        userId,
        path: req.originalUrl,
        method: req.method,
        userAgent: req.get('user-agent'),
        blocked: false,
        details: { searchesInWindow: count },
      });
    }
  }

  async trackRegistration(req: Request, mobile?: string): Promise<void> {
    const ip = getClientIp(req);
    const count = this.incrementCounter(`reg:${ip}`, 60 * 60_000);
    if (count >= envConfig.abuseDetection.registrationAbuseThreshold) {
      this.applySoftBlock(ip, 'Rapid automated registration pattern');
      await this.recordEvent({
        type: 'SUSPICIOUS_REGISTRATION',
        severity: 'HIGH',
        ip,
        mobile,
        path: req.originalUrl,
        method: req.method,
        userAgent: req.get('user-agent'),
        blocked: true,
        details: { registrationsInHour: count },
      });
    }
  }

  async getDashboardMetrics(hours = 24) {
    const since = new Date(Date.now() - hours * 60 * 60_000);
    const [
      totalBlockedRequests,
      failedLoginAttempts,
      otpAbuseEvents,
      rateLimitedRequests,
      activeIncidents,
      suspiciousIps,
      recentAdminActivities,
    ] = await Promise.all([
      SecurityEvent.countDocuments({ createdAt: { $gte: since }, blocked: true }),
      SecurityEvent.countDocuments({
        createdAt: { $gte: since },
        type: { $in: ['PIN_BRUTE_FORCE', 'ADMIN_LOGIN_FAILED', 'ADMIN_MFA_FAILED'] },
      }),
      SecurityEvent.countDocuments({ createdAt: { $gte: since }, type: 'OTP_ABUSE' }),
      SecurityEvent.countDocuments({ createdAt: { $gte: since }, type: 'RATE_LIMIT_EXCEEDED' }),
      SecurityEvent.find({
        createdAt: { $gte: since },
        severity: { $in: ['HIGH', 'CRITICAL'] },
      })
        .sort({ createdAt: -1 })
        .limit(20),
      SecurityEvent.aggregate([
        { $match: { createdAt: { $gte: since } } },
        {
          $group: {
            _id: '$ip',
            totalEvents: { $sum: 1 },
            blockedCount: { $sum: { $cond: ['$blocked', 1, 0] } },
            lastSeen: { $max: '$createdAt' },
            types: { $addToSet: '$type' },
          },
        },
        { $sort: { totalEvents: -1 } },
        { $limit: 15 },
      ]),
      AuditLog.find({ action: { $regex: '^ADMIN_' } })
        .sort({ createdAt: -1 })
        .limit(20)
        .populate('actorId', 'name mobile adminRole'),
    ]);

    return {
      windowHours: hours,
      totalBlockedRequests,
      failedLoginAttempts,
      otpAbuseEvents,
      rateLimitedRequests,
      activeSoftBlocks: Array.from(this.softBlocks.entries()).map(([ip, v]) => ({
        ip,
        reason: v.reason,
        blockedUntil: new Date(v.blockedUntil).toISOString(),
      })),
      suspiciousIps: suspiciousIps.map((item) => ({
        ip: item._id,
        totalEvents: item.totalEvents,
        blockedCount: item.blockedCount,
        lastSeen: item.lastSeen,
        types: item.types,
      })),
      activeIncidents,
      recentAdminActivities,
    };
  }
}

export const securityMonitor = new SecurityMonitorService();
