import mongoose, { Document, Schema } from "mongoose";
import { UserRole } from "../types/sourceTypes.js";

export type AuthProvider = "local" | "google" | "hybrid";

export interface IUser extends Document {
  name: string;
  email: string;
  passwordHash?: string;
  googleId?: string;
  authProvider: AuthProvider;
  avatarUrl?: string;
  role: UserRole;
  organization?: string;
  isActive: boolean;
  lastLoginAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: false },
    googleId: { type: String, required: false, unique: true, sparse: true, trim: true },
    authProvider: {
      type: String,
      enum: ["local", "google", "hybrid"],
      default: "local",
      required: true,
    },
    avatarUrl: { type: String, trim: true, maxlength: 512 },
    role: {
      type: String,
      enum: Object.values(UserRole),
      default: UserRole.ENGINEER,
      required: true,
    },
    organization: { type: String, trim: true, maxlength: 120 },
    isActive: { type: Boolean, default: true },
    lastLoginAt: { type: Date },
  },
  { timestamps: true, collection: "users" }
);

export const UserModel = mongoose.model<IUser>("User", userSchema);
