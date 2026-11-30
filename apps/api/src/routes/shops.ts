import { Router, Request, Response } from 'express';
import mongoose from 'mongoose';
import { Shop } from '../models/Shop';
import { User } from '../models/User';
import { ShopCustomer } from '../models/ShopCustomer';
import { CreditEntry } from '../models/CreditEntry';
import { Payment } from '../models/Payment';
import { authenticate, requireShopOwner } from '../middleware/auth';
import { AuditLog } from '../models/AuditLog';

export function createShopRouter(): Router {
  const router = Router();
  router.use(authenticate);
  router.use(requireShopOwner());

  /**
   * POST /api/v1/shops
   * Creates a new shop owned by the authenticated user
   */
  router.post('/', async (req: Request, res: Response) => {
    try {
      const { name, category, phone, address } = req.body;
      const ownerId = req.user!.userId;

      if (!name || typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 100) {
        return res.status(400).json({
          success: false,
          error: { code: 'INVALID_INPUT', message: 'Shop name must be between 2 and 100 characters long.' },
        });
      }

      const userObjId = new mongoose.Types.ObjectId(ownerId);

      // Check if user has any existing active shops
      const existingActiveCount = await Shop.countDocuments({
        ownerId: userObjId,
        status: 'ACTIVE',
      });

      // First store automatically becomes primary
      const isPrimary = existingActiveCount === 0;

      const shop = await Shop.create({
        ownerId: userObjId,
        name: name.trim(),
        category: category?.trim() || 'Kirana & Grocery',
        phone: phone?.trim(),
        address,
        status: 'ACTIVE',
        isPrimary,
      });

      // Synchronize role architecture and primary store reference
      if (isPrimary) {
        await User.findByIdAndUpdate(ownerId, {
          $addToSet: { roles: { $each: ['CUSTOMER', 'SHOP_OWNER'] } },
          $set: {
            accountType: 'SHOP_OWNER',
            activeMode: 'SHOP_OWNER',
            isOnboarded: true,
            primaryShopId: shop._id,
          },
        });
      } else {
        await User.findByIdAndUpdate(ownerId, {
          $addToSet: { roles: { $each: ['CUSTOMER', 'SHOP_OWNER'] } },
          $set: {
            accountType: 'SHOP_OWNER',
            activeMode: 'SHOP_OWNER',
            isOnboarded: true,
          },
        });
      }

      // Audit log
      await AuditLog.create({
        actorId: userObjId,
        action: 'SHOP_CREATED',
        entityType: 'Shop',
        entityId: shop._id,
        shopId: shop._id,
        metadata: { name: shop.name, isPrimary },
      });

      return res.status(201).json({
        success: true,
        data: shop,
        message: 'Shop created successfully.',
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: { code: 'SHOP_CREATE_FAILED', message: err.message || 'Failed to create shop.' },
      });
    }
  });

  /**
   * GET /api/v1/shops
   * Lists all shops owned by the authenticated caller, ordered by primary first
   */
  router.get('/', async (req: Request, res: Response) => {
    try {
      const ownerId = req.user!.userId;
      const includeArchived = req.query.includeArchived === 'true';

      const filter: any = {
        ownerId: new mongoose.Types.ObjectId(ownerId),
      };
      if (!includeArchived) {
        filter.status = { $ne: 'ARCHIVED' };
      }

      const shops = await Shop.find(filter).sort({ isPrimary: -1, createdAt: -1 });

      // If user has active shops but none designated as primary, designate the first one
      const activeShops = shops.filter((s) => s.status === 'ACTIVE');
      if (activeShops.length > 0 && !activeShops.some((s) => s.isPrimary)) {
        activeShops[0].isPrimary = true;
        await Shop.findByIdAndUpdate(activeShops[0]._id, { $set: { isPrimary: true } });
        await User.findByIdAndUpdate(ownerId, { $set: { primaryShopId: activeShops[0]._id } });
      }

      return res.status(200).json({
        success: true,
        data: shops,
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: { code: 'FETCH_SHOPS_FAILED', message: err.message },
      });
    }
  });

  /**
   * GET /api/v1/shops/:shopId
   * Retrieves shop details with ownership verification
   */
  router.get('/:shopId', async (req: Request, res: Response) => {
    try {
      const { shopId } = req.params;
      const ownerId = req.user!.userId;

      if (!mongoose.Types.ObjectId.isValid(shopId)) {
        return res.status(400).json({
          success: false,
          error: { code: 'INVALID_ID', message: 'Invalid shop ID.' },
        });
      }

      const shop = await Shop.findById(shopId);
      if (!shop) {
        return res.status(404).json({
          success: false,
          error: { code: 'NOT_FOUND', message: 'Shop not found.' },
        });
      }

      if (shop.ownerId.toString() !== ownerId) {
        return res.status(403).json({
          success: false,
          error: { code: 'FORBIDDEN', message: 'You do not have permission to access this shop.' },
        });
      }

      return res.status(200).json({
        success: true,
        data: shop,
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: { code: 'FETCH_SHOP_FAILED', message: err.message },
      });
    }
  });

  /**
   * PUT /api/v1/shops/:shopId (and PATCH /api/v1/shops/:shopId)
   * Updates shop details with ownership and name validation
   */
  const handleUpdateShop = async (req: Request, res: Response) => {
    try {
      const { shopId } = req.params;
      const ownerId = req.user!.userId;
      const { name, category, phone, address } = req.body;

      if (!mongoose.Types.ObjectId.isValid(shopId)) {
        return res.status(400).json({
          success: false,
          error: { code: 'INVALID_ID', message: 'Invalid shop ID.' },
        });
      }

      const shop = await Shop.findById(shopId);
      if (!shop) {
        return res.status(404).json({
          success: false,
          error: { code: 'NOT_FOUND', message: 'Shop not found.' },
        });
      }

      if (shop.ownerId.toString() !== ownerId) {
        return res.status(403).json({
          success: false,
          error: { code: 'FORBIDDEN', message: 'You do not have permission to modify this shop.' },
        });
      }

      if (shop.status === 'ARCHIVED') {
        return res.status(400).json({
          success: false,
          error: { code: 'SHOP_ARCHIVED', message: 'Cannot edit an archived shop.' },
        });
      }

      if (name !== undefined) {
        const trimmedName = typeof name === 'string' ? name.trim() : '';
        if (!trimmedName || trimmedName.length < 2 || trimmedName.length > 100) {
          return res.status(400).json({
            success: false,
            error: { code: 'INVALID_INPUT', message: 'Shop name must be between 2 and 100 characters long.' },
          });
        }
        shop.name = trimmedName;
      }

      if (category !== undefined) shop.category = category.trim();
      if (phone !== undefined) shop.phone = phone.trim();
      if (address !== undefined) shop.address = address;

      await shop.save();

      // Audit log
      await AuditLog.create({
        actorId: new mongoose.Types.ObjectId(ownerId),
        action: 'SHOP_UPDATED' as any,
        entityType: 'Shop',
        entityId: shop._id,
        shopId: shop._id,
        metadata: { name: shop.name },
      });

      return res.status(200).json({
        success: true,
        data: shop,
        message: 'Shop updated successfully.',
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: { code: 'UPDATE_SHOP_FAILED', message: err.message },
      });
    }
  };

  router.put('/:shopId', handleUpdateShop);
  router.patch('/:shopId', handleUpdateShop);

  /**
   * POST /api/v1/shops/:shopId/primary
   * Designates a store as the owner's primary default store atomically
   */
  router.post('/:shopId/primary', async (req: Request, res: Response) => {
    try {
      const { shopId } = req.params;
      const ownerId = req.user!.userId;

      if (!mongoose.Types.ObjectId.isValid(shopId)) {
        return res.status(400).json({
          success: false,
          error: { code: 'INVALID_ID', message: 'Invalid shop ID.' },
        });
      }

      const shop = await Shop.findById(shopId);
      if (!shop) {
        return res.status(404).json({
          success: false,
          error: { code: 'NOT_FOUND', message: 'Shop not found.' },
        });
      }

      if (shop.ownerId.toString() !== ownerId) {
        return res.status(403).json({
          success: false,
          error: { code: 'FORBIDDEN', message: 'You do not have permission to manage this shop.' },
        });
      }

      if (shop.status !== 'ACTIVE') {
        return res.status(400).json({
          success: false,
          error: { code: 'INVALID_STATE', message: 'Only active stores can be designated as primary.' },
        });
      }

      const userObjId = new mongoose.Types.ObjectId(ownerId);

      // Atomic update: Demote existing primary shops for this owner
      await Shop.updateMany(
        { ownerId: userObjId, _id: { $ne: shop._id } },
        { $set: { isPrimary: false } }
      );

      // Promote target shop
      shop.isPrimary = true;
      await shop.save();

      // Update owner's profile reference
      await User.findByIdAndUpdate(userObjId, {
        $set: { primaryShopId: shop._id },
      });

      await AuditLog.create({
        actorId: userObjId,
        action: 'SHOP_PRIMARY_SET' as any,
        entityType: 'Shop',
        entityId: shop._id,
        shopId: shop._id,
        metadata: { shopName: shop.name },
      });

      return res.status(200).json({
        success: true,
        data: shop,
        message: 'Primary store updated successfully.',
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: { code: 'SET_PRIMARY_FAILED', message: err.message },
      });
    }
  });

  /**
   * DELETE /api/v1/shops/:shopId
   * Safely deletes or archives a shop, enforcing financial ledger protection
   */
  router.delete('/:shopId', async (req: Request, res: Response) => {
    try {
      const { shopId } = req.params;
      const ownerId = req.user!.userId;

      if (!mongoose.Types.ObjectId.isValid(shopId)) {
        return res.status(400).json({
          success: false,
          error: { code: 'INVALID_ID', message: 'Invalid shop ID.' },
        });
      }

      const shop = await Shop.findById(shopId);
      if (!shop) {
        return res.status(404).json({
          success: false,
          error: { code: 'NOT_FOUND', message: 'Shop not found.' },
        });
      }

      if (shop.ownerId.toString() !== ownerId) {
        return res.status(403).json({
          success: false,
          error: { code: 'FORBIDDEN', message: 'You do not have permission to delete this shop.' },
        });
      }

      if (shop.status === 'ARCHIVED') {
        return res.status(400).json({
          success: false,
          error: { code: 'ALREADY_ARCHIVED', message: 'Store is already archived.' },
        });
      }

      const userObjId = new mongoose.Types.ObjectId(ownerId);

      // Financial Data Protection Check: Never destroy financial ledger records
      const [creditCount, paymentCount, customerCount] = await Promise.all([
        CreditEntry.countDocuments({ shopId: shop._id }),
        Payment.countDocuments({ shopId: shop._id }),
        ShopCustomer.countDocuments({ shopId: shop._id }),
      ]);

      const hasFinancialRecords = creditCount > 0 || paymentCount > 0 || customerCount > 0;

      // Primary Store Reassignment Check
      let nextPrimaryShopId: string | null = null;
      if (shop.isPrimary) {
        const nextActiveShop = await Shop.findOne({
          ownerId: userObjId,
          status: 'ACTIVE',
          _id: { $ne: shop._id },
        }).sort({ createdAt: -1 });

        if (nextActiveShop) {
          nextActiveShop.isPrimary = true;
          await nextActiveShop.save();
          await User.findByIdAndUpdate(userObjId, { $set: { primaryShopId: nextActiveShop._id } });
          nextPrimaryShopId = nextActiveShop._id.toString();
        } else {
          await User.findByIdAndUpdate(userObjId, { $unset: { primaryShopId: 1 } });
        }
      }

      if (hasFinancialRecords) {
        // Safe Archival: Store contains ledger records; archive it to protect history
        shop.status = 'ARCHIVED';
        shop.isPrimary = false;
        await shop.save();

        await AuditLog.create({
          actorId: userObjId,
          action: 'SHOP_ARCHIVED' as any,
          entityType: 'Shop',
          entityId: shop._id,
          shopId: shop._id,
          metadata: {
            reason: 'Store contains ledger entries; archived to preserve financial records.',
            creditCount,
            paymentCount,
            customerCount,
          },
        });

        return res.status(200).json({
          success: true,
          data: {
            archived: true,
            deleted: false,
            shopId: shop._id.toString(),
            primaryShopId: nextPrimaryShopId,
          },
          message: 'Store safely archived to preserve customer ledger and transaction history.',
        });
      } else {
        // Permanent Deletion: Store has 0 customers and 0 transactions
        await Shop.findByIdAndDelete(shop._id);

        await AuditLog.create({
          actorId: userObjId,
          action: 'SHOP_DELETED' as any,
          entityType: 'Shop',
          entityId: shop._id,
          metadata: { shopName: shop.name },
        });

        return res.status(200).json({
          success: true,
          data: {
            archived: false,
            deleted: true,
            shopId: shop._id.toString(),
            primaryShopId: nextPrimaryShopId,
          },
          message: 'Store deleted successfully.',
        });
      }
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: { code: 'DELETE_SHOP_FAILED', message: err.message },
      });
    }
  });

  return router;
}
