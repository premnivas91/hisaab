import mongoose, { Document, Schema } from 'mongoose';

export interface IPinRecoveryChallenge extends Document {
  tokenHash: string;
  userId: mongoose.Types.ObjectId;
  mobile: string;
  firebaseUid: string;
  purpose: 'PIN_RECOVERY';
  expiresAt: Date;
  consumedAt?: Date;
  operationId?: string;
  reservedAt?: Date;
  reservedUntil?: Date;
  createdAt: Date;
}

const PinRecoveryChallengeSchema = new Schema<IPinRecoveryChallenge>({
  tokenHash: { type: String, required: true, unique: true, select: false },
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  mobile: { type: String, required: true },
  firebaseUid: { type: String, required: true },
  purpose: { type: String, enum: ['PIN_RECOVERY'], required: true },
  expiresAt: { type: Date, required: true, index: { expires: 0 } },
  consumedAt: { type: Date },
  operationId: { type: String, sparse: true, index: true },
  reservedAt: { type: Date },
  reservedUntil: { type: Date, index: true },
}, { timestamps: true });

export const PinRecoveryChallenge = mongoose.model<IPinRecoveryChallenge>('PinRecoveryChallenge', PinRecoveryChallengeSchema);
