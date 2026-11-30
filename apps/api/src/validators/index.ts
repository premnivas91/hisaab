/**
 * Centralized Input Validation & Sanitization Module for Hisaab Platform
 * Strict allowlists and boundary checks for all sensitive domain inputs.
 */

export interface ValidationResult<T = any> {
  isValid: boolean;
  data?: T;
  error?: string;
  errors?: string[];
}

/**
 * Validates and normalizes Indian mobile numbers (10 digits starting with 6, 7, 8, or 9).
 * Preserves existing E.164 (+91) format.
 */
export function validateMobileNumber(phone: string): ValidationResult<string> {
  if (!phone || typeof phone !== 'string') {
    return { isValid: false, error: 'Mobile number is required and must be a string.' };
  }

  // Remove whitespace, hyphens, and parentheses
  const cleaned = phone.replace(/[\s\-\(\)]/g, '');

  // Match optional leading +91 or 0, followed by 10 digits starting with 6-9
  const indianRegex = /^(?:\+91|91|0)?([6-9]\d{9})$/;
  const match = cleaned.match(indianRegex);

  if (!match) {
    return {
      isValid: false,
      error: 'Invalid mobile number. Please provide a valid 10-digit Indian mobile number.',
    };
  }

  // Return standard E.164 formatted number: +91XXXXXXXXXX
  return { isValid: true, data: `+91${match[1]}` };
}

/**
 * Validates email address format
 */
export function validateEmail(email?: string): ValidationResult<string | undefined> {
  if (!email || !email.trim()) {
    return { isValid: true, data: undefined };
  }

  const cleaned = email.trim().toLowerCase();
  const emailRegex = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;

  if (cleaned.length > 254 || !emailRegex.test(cleaned)) {
    return { isValid: false, error: 'Invalid email address format.' };
  }

  return { isValid: true, data: cleaned };
}

/**
 * Validates user full name
 */
export function validateUserName(name: string): ValidationResult<string> {
  if (!name || typeof name !== 'string') {
    return { isValid: false, error: 'Name is required.' };
  }

  const trimmed = name.trim();
  if (trimmed.length < 2 || trimmed.length > 100) {
    return { isValid: false, error: 'Name must be between 2 and 100 characters.' };
  }

  // Allow letters, spaces, dots, hyphens, and apostrophes
  const nameRegex = /^[a-zA-Z\u0900-\u0D7F\s\.\-']{2,100}$/;
  if (!nameRegex.test(trimmed)) {
    return { isValid: false, error: 'Name contains invalid characters.' };
  }

  return { isValid: true, data: trimmed };
}

/**
 * Validates monetary amounts for transactions (credits and payments)
 */
export function validateTransactionAmount(amount: any): ValidationResult<number> {
  const num = typeof amount === 'number' ? amount : parseFloat(amount);

  if (isNaN(num) || !isFinite(num)) {
    return { isValid: false, error: 'Transaction amount must be a valid number.' };
  }

  if (num <= 0) {
    return { isValid: false, error: 'Transaction amount must be greater than zero.' };
  }

  // Max transaction limit: 10,000,000 (1 Crore INR) per single transaction entry
  if (num > 10000000) {
    return { isValid: false, error: 'Transaction amount exceeds maximum single-entry limit of ₹10,000,000.' };
  }

  // Round to 2 decimal places to avoid float precision exploits
  const rounded = Math.round(num * 100) / 100;
  return { isValid: true, data: rounded };
}

/**
 * Validates transaction dates
 */
export function validateTransactionDate(dateInput?: any): ValidationResult<Date> {
  if (!dateInput) {
    return { isValid: true, data: new Date() };
  }

  const parsed = new Date(dateInput);
  if (isNaN(parsed.getTime())) {
    return { isValid: false, error: 'Invalid transaction date format.' };
  }

  // Prevent dates more than 5 years in the past or more than 1 day in the future
  const now = new Date();
  const maxFuture = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const minPast = new Date(now.getTime() - 5 * 365 * 24 * 60 * 60 * 1000);

  if (parsed > maxFuture) {
    return { isValid: false, error: 'Transaction date cannot be in the future.' };
  }

  if (parsed < minPast) {
    return { isValid: false, error: 'Transaction date cannot be older than 5 years.' };
  }

  return { isValid: true, data: parsed };
}

/**
 * Validates 24-character hex MongoDB ObjectId
 */
export function validateObjectId(id: string): boolean {
  if (!id || typeof id !== 'string') return false;
  return /^[0-9a-fA-F]{24}$/.test(id);
}

/**
 * Validates safe pagination parameters
 */
export function validatePaginationParams(page?: any, limit?: any): { page: number; limit: number } {
  const p = Math.max(1, parseInt(page, 10) || 1);
  const l = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
  return { page: p, limit: l };
}

/**
 * Validates file upload metadata (MIME type, extension, size)
 */
export function validateUploadedFile(file: {
  mimetype: string;
  size: number;
  originalname: string;
}): ValidationResult<boolean> {
  const allowedMimeTypes = [
    'image/jpeg',
    'image/png',
    'image/webp',
    'application/pdf',
  ];

  const maxSizeBytes = 5 * 1024 * 1024; // 5 MB

  if (!allowedMimeTypes.includes(file.mimetype.toLowerCase())) {
    return {
      isValid: false,
      error: `Unsupported file type: ${file.mimetype}. Allowed types: JPEG, PNG, WebP, PDF.`,
    };
  }

  if (file.size > maxSizeBytes) {
    return {
      isValid: false,
      error: `File size exceeds maximum limit of 5MB. Current size: ${(file.size / (1024 * 1024)).toFixed(2)}MB.`,
    };
  }

  // Ensure safe filename without path traversal characters
  if (file.originalname.includes('..') || file.originalname.includes('/') || file.originalname.includes('\\')) {
    return { isValid: false, error: 'Potentially malicious filename detected.' };
  }

  return { isValid: true, data: true };
}
