import mongoose, { Schema, Document } from 'mongoose';

export type ChallengeLifecycleState = 'ISSUED' | 'RESERVED' | 'CONSUMED' | 'EXPIRED';

export interface IRegistrationChallenge extends Document {
  tokenHash: string;
  mobile: string;
  firebaseUid: string;
  purpose: 'REGISTRATION';
  expiresAt: Date;
  consumedAt?: Date;
  operationId?: string;
  reservedAt?: Date;
  reservedUntil?: Date;
  createdAt: Date;
}

const RegistrationChallengeSchema = new Schema<IRegistrationChallenge>({
  tokenHash: { type: String, required: true, unique: true, select: false },
  mobile: { type: String, required: true },
  firebaseUid: { type: String, required: true },
  purpose: { type: String, enum: ['REGISTRATION'], required: true },
  expiresAt: { type: Date, required: true, index: { expires: 0 } },
  consumedAt: { type: Date },
  operationId: { type: String, sparse: true, index: true },
  reservedAt: { type: Date },
  reservedUntil: { type: Date, index: true },
}, { timestamps: true });

RegistrationChallengeSchema.index({ expiresAt: 1, consumedAt: 1 });
export const RegistrationChallenge = mongoose.model<IRegistrationChallenge>('RegistrationChallenge', RegistrationChallengeSchema);
