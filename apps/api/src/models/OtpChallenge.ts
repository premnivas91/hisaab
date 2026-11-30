import mongoose, { Schema, Document } from 'mongoose';

export interface IOtpChallenge extends Document {
  mobile: string;
  otpHash: string;
  attempts: number;
  consumed: boolean;
  expiresAt: Date;
  cooldownUntil: Date;
  createdAt: Date;
}

const OtpChallengeSchema = new Schema<IOtpChallenge>(
  {
    mobile: {
      type: String,
      required: true,
      index: true,
    },
    otpHash: {
      type: String,
      required: true,
    },
    attempts: {
      type: Number,
      default: 0,
    },
    consumed: {
      type: Boolean,
      default: false,
    },
    expiresAt: {
      type: Date,
      required: true,
      index: { expires: 0 }, // TTL index auto-deletes expired records
    },
    cooldownUntil: {
      type: Date,
      required: true,
    },
  },
  {
    timestamps: true,
  }
);

OtpChallengeSchema.index({ mobile: 1, createdAt: -1 });

export const OtpChallenge = mongoose.model<IOtpChallenge>('OtpChallenge', OtpChallengeSchema);
