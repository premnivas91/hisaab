import crypto from 'crypto';
import mongoose from 'mongoose';
import { ShopInvitation, IShopInvitation } from '../models/ShopInvitation';
import { ShopCustomer } from '../models/ShopCustomer';
import { Shop } from '../models/Shop';
import { User } from '../models/User';
import { AuditLog } from '../models/AuditLog';
import { hashString } from '../utils/security';
import { deliverBusinessNotifications, planInvitationNotification } from './businessNotifications';

export interface CreateInvitationResult {
  invitation: IShopInvitation;
  plainToken: string;
}

export class InvitationService {
  /**
   * Generates a high-entropy cryptographically random token
   */
  generateToken(): string {
    return crypto.randomBytes(32).toString('hex'); // 64 hex characters
  }

  /**
   * Creates an invitation for a customer to link their Hisaab account
   */
  async createInvitation(params: {
    shopId: string;
    shopCustomerId: string;
    invitedBy: string;
    expiresInDays?: number;
  }): Promise<CreateInvitationResult> {
    const { shopId, shopCustomerId, invitedBy, expiresInDays = 7 } = params;

    const customer = await ShopCustomer.findOne({ _id: shopCustomerId, shopId });
    if (!customer) {
      throw new Error('Customer record not found for this shop.');
    }

    // Revoke any existing pending invitations for this customer record
    await ShopInvitation.updateMany(
      { shopCustomerId, status: 'PENDING' },
      { $set: { status: 'REVOKED', revokedAt: new Date(), revokedBy: new mongoose.Types.ObjectId(invitedBy) } }
    );

    const plainToken = this.generateToken();
    const tokenHash = hashString(plainToken);

    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + (expiresInDays > 0 && expiresInDays <= 30 ? expiresInDays : 7));

    const invitation = await ShopInvitation.create({
      shopId: new mongoose.Types.ObjectId(shopId),
      shopCustomerId: new mongoose.Types.ObjectId(shopCustomerId),
      invitedBy: new mongoose.Types.ObjectId(invitedBy),
      recipientMobile: customer.customerPhone,
      recipientName: customer.customerName,
      tokenHash,
      status: 'PENDING',
      expiresAt,
    });

    // Update customer invitationStatus to INVITED
    customer.invitationStatus = 'INVITED';
    await customer.save();

    await AuditLog.create({
      actorId: new mongoose.Types.ObjectId(invitedBy),
      action: 'INVITATION_CREATED',
      entityType: 'ShopInvitation',
      entityId: invitation._id,
      shopId: new mongoose.Types.ObjectId(shopId),
      metadata: {
        shopCustomerId,
        recipientMobile: customer.customerPhone,
        expiresAt: expiresAt.toISOString(),
      },
    });

    try {
      const recipient = await User.findOne({ mobile: customer.customerPhone, status: 'ACTIVE' });
      await deliverBusinessNotifications(planInvitationNotification({
        created: true,
        duplicate: false,
        invitationId: invitation._id.toString(),
        shopName: (await Shop.findById(shopId))?.name || 'A shop',
        recipientUserId: recipient?._id.toString(),
        recipientStatus: recipient?.status,
      }));
    } catch {
      // The invitation remains valid if the inbox write fails.
    }

    return { invitation, plainToken };
  }

  /**
   * Validates invitation token without exposing private data
   */
  async getPublicInvitationDetails(plainToken: string) {
    const tokenHash = hashString(plainToken);
    const invite = await ShopInvitation.findOne({ tokenHash }).populate<{ shopId: any }>('shopId');

    if (!invite) {
      return { isValid: false, reason: 'NOT_FOUND' };
    }

    // Check expiration
    if (invite.status === 'PENDING' && new Date() > invite.expiresAt) {
      invite.status = 'EXPIRED';
      await invite.save();
    }

    const isValid = invite.status === 'PENDING';
    const mobile = invite.recipientMobile;
    // Mask mobile e.g. +91 98****3210
    const maskedMobile =
      mobile.length >= 10
        ? `${mobile.slice(0, 5)}****${mobile.slice(-4)}`
        : '****';

    return {
      isValid,
      status: invite.status,
      shopName: invite.shopId?.name || 'Local Store',
      recipientMobileMasked: maskedMobile,
      expiresAt: invite.expiresAt.toISOString(),
    };
  }

  /**
   * Accepts invitation ensuring caller's verified phone matches recipient phone
   */
  async acceptInvitation(plainToken: string, user: { userId: string; mobile: string }) {
    const tokenHash = hashString(plainToken);

    // Atomically find and update status from PENDING to ACCEPTED to prevent concurrent race conditions
    const now = new Date();
    const invite = await ShopInvitation.findOne({ tokenHash });

    if (!invite) {
      throw new Error('Invitation not found.');
    }

    if (invite.status === 'REVOKED') {
      throw new Error('This invitation has been revoked by the store owner.');
    }

    if (invite.status === 'ACCEPTED') {
      throw new Error('This invitation has already been accepted.');
    }

    if (invite.status === 'EXPIRED' || now > invite.expiresAt) {
      invite.status = 'EXPIRED';
      await invite.save();
      throw new Error('This invitation has expired.');
    }

    // Security verification: Authenticated user phone must match recipient phone exactly
    if (user.mobile !== invite.recipientMobile) {
      throw new Error(
        `This invitation was sent to ${invite.recipientMobile}. You are logged in as ${user.mobile}.`
      );
    }

    // Concurrency lock using atomic update
    const updatedInvite = await ShopInvitation.findOneAndUpdate(
      { _id: invite._id, status: 'PENDING' },
      {
        $set: {
          status: 'ACCEPTED',
          acceptedAt: now,
          acceptedBy: new mongoose.Types.ObjectId(user.userId),
        },
      },
      { new: true }
    );

    if (!updatedInvite) {
      throw new Error('Invitation was accepted concurrently by another session.');
    }

    // Link customer record to the registered User ID
    const customer = await ShopCustomer.findById(invite.shopCustomerId);
    if (customer) {
      customer.customerId = new mongoose.Types.ObjectId(user.userId);
      customer.invitationStatus = 'REGISTERED';
      customer.linkingStatus = 'LINKED';
      customer.linkedAt = now;
      await customer.save();
    }

    const shop = await Shop.findById(invite.shopId);

    await AuditLog.create({
      actorId: new mongoose.Types.ObjectId(user.userId),
      action: 'INVITATION_ACCEPTED',
      entityType: 'ShopInvitation',
      entityId: invite._id,
      shopId: invite.shopId,
      metadata: {
        shopCustomerId: invite.shopCustomerId.toString(),
        recipientMobile: user.mobile,
      },
    });

    return {
      accepted: true,
      shopCustomerId: invite.shopCustomerId.toString(),
      shopId: invite.shopId.toString(),
      shopName: shop?.name || 'Local Store',
    };
  }

  /**
   * Revokes an existing invitation
   */
  async revokeInvitation(shopId: string, invitationId: string, actorId: string) {
    const invite = await ShopInvitation.findOne({ _id: invitationId, shopId });
    if (!invite) {
      throw new Error('Invitation not found for this shop.');
    }

    if (invite.status !== 'PENDING') {
      throw new Error(`Cannot revoke invitation with status ${invite.status}.`);
    }

    invite.status = 'REVOKED';
    invite.revokedAt = new Date();
    invite.revokedBy = new mongoose.Types.ObjectId(actorId);
    await invite.save();

    await AuditLog.create({
      actorId: new mongoose.Types.ObjectId(actorId),
      action: 'INVITATION_REVOKED',
      entityType: 'ShopInvitation',
      entityId: invite._id,
      shopId: new mongoose.Types.ObjectId(shopId),
    });

    return invite;
  }
}
