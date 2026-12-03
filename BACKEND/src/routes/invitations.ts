import { Router, Request, Response } from 'express';
import mongoose from 'mongoose';
import { ShopInvitation } from '../models/ShopInvitation';
import { Shop } from '../models/Shop';
import { authenticate, requireShopOwner } from '../middleware/auth';
import { searchRateLimiter } from '../middleware/rateLimit';
import { InvitationService } from '../services/invitation.service';

export function createInvitationRouter(): Router {
  const router = Router();
  const invitationService = new InvitationService();

  async function verifyShopOwnership(shopId: string, ownerId: string): Promise<boolean> {
    if (!mongoose.Types.ObjectId.isValid(shopId)) return false;
    const shop = await Shop.findById(shopId);
    return !!(shop && shop.ownerId.toString() === ownerId);
  }

  /**
   * POST /api/v1/shops/:shopId/invitations
   * Merchant creates an invitation for a customer
   */
  router.post('/shops/:shopId/invitations', authenticate, requireShopOwner(), async (req: Request, res: Response) => {
    try {
      const { shopId } = req.params;
      const ownerId = req.user!.userId;
      const { shopCustomerId, expiresInDays } = req.body;

      if (!await verifyShopOwnership(shopId, ownerId)) {
        return res.status(403).json({
          success: false,
          error: { code: 'FORBIDDEN', message: 'Unauthorized to invite customers for this shop.' },
        });
      }

      if (!shopCustomerId) {
        return res.status(400).json({
          success: false,
          error: { code: 'INVALID_INPUT', message: 'shopCustomerId is required.' },
        });
      }

      const { invitation, plainToken } = await invitationService.createInvitation({
        shopId,
        shopCustomerId,
        invitedBy: ownerId,
        expiresInDays,
      });

      // Construct invite deep link URL
      const appUrl = process.env.CLIENT_URL || 'http://localhost:8081';
      const invitationUrl = `${appUrl}/invite?token=${plainToken}`;

      const data: any = invitation.toJSON();
      data.invitationUrl = invitationUrl;
      data.token = plainToken; // Returned once upon creation so shopkeeper can share via WhatsApp/SMS

      return res.status(201).json({
        success: true,
        data,
        message: 'Customer invitation created successfully.',
      });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVITATION_CREATION_FAILED', message: err.message },
      });
    }
  });

  /**
   * GET /api/v1/shops/:shopId/invitations
   * Lists invitations created for this shop
   */
  router.get('/shops/:shopId/invitations', authenticate, requireShopOwner(), async (req: Request, res: Response) => {
    try {
      const { shopId } = req.params;
      const ownerId = req.user!.userId;
      const { shopCustomerId } = req.query;

      if (!await verifyShopOwnership(shopId, ownerId)) {
        return res.status(403).json({
          success: false,
          error: { code: 'FORBIDDEN', message: 'Unauthorized access.' },
        });
      }

      const query: any = { shopId };
      if (shopCustomerId !== undefined) {
        if (typeof shopCustomerId !== 'string' || !mongoose.Types.ObjectId.isValid(shopCustomerId)) {
          return res.status(400).json({
            success: false,
            error: { code: 'INVALID_ID', message: 'Invalid shopCustomerId.' },
          });
        }
        query.shopCustomerId = shopCustomerId;
      }

      const invitations = await ShopInvitation.find(query).sort({ createdAt: -1 });

      return res.status(200).json({
        success: true,
        data: invitations,
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: { code: 'FETCH_INVITATIONS_FAILED', message: err.message },
      });
    }
  });

  /**
   * POST /api/v1/shops/:shopId/invitations/:invitationId/revoke
   * Revokes an existing invitation
   */
  router.post('/shops/:shopId/invitations/:invitationId/revoke', authenticate, requireShopOwner(), async (req: Request, res: Response) => {
    try {
      const { shopId, invitationId } = req.params;
      const ownerId = req.user!.userId;

      if (!await verifyShopOwnership(shopId, ownerId)) {
        return res.status(403).json({
          success: false,
          error: { code: 'FORBIDDEN', message: 'Unauthorized.' },
        });
      }

      const revoked = await invitationService.revokeInvitation(shopId, invitationId, ownerId);

      return res.status(200).json({
        success: true,
        data: revoked,
        message: 'Invitation revoked successfully.',
      });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: { code: 'REVOKE_FAILED', message: err.message },
      });
    }
  });

  /**
   * GET /api/v1/invitations/:token
   * Public inspection endpoint: customer checks invite validity before logging in
   */
  router.get('/invitations/:token', searchRateLimiter, async (req: Request, res: Response) => {
    try {
      const { token } = req.params;
      const details = await invitationService.getPublicInvitationDetails(token);

      return res.status(200).json({
        success: true,
        data: details,
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: { code: 'INSPECT_INVITATION_FAILED', message: err.message },
      });
    }
  });

  /**
   * POST /api/v1/invitations/:token/accept
   * Authenticated customer accepts the invitation
   */
  router.post('/invitations/:token/accept', searchRateLimiter, authenticate, async (req: Request, res: Response) => {
    try {
      const { token } = req.params;
      const user = {
        userId: req.user!.userId,
        mobile: req.user!.mobile,
      };

      const result = await invitationService.acceptInvitation(token, user);

      return res.status(200).json({
        success: true,
        data: result,
        message: 'Store invitation accepted successfully! Account linked.',
      });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVITATION_ACCEPT_FAILED', message: err.message },
      });
    }
  });

  return router;
}
