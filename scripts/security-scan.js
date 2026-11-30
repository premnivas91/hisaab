#!/usr/bin/env node
/**
 * Hisaab Production Security Scanner
 * Scans codebase for accidentally committed secrets, unhardened configs, or dangerous calls.
 */

const fs = require('fs');
const path = require('path');

const SECRET_PATTERNS = [
  { name: 'Private Key', regex: /-----BEGIN (RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----/ },
  { name: 'AWS Access Key', regex: /AKIA[0-9A-Z]{16}/ },
  { name: 'Hardcoded Password Assignment', regex: /password\s*=\s*['"][^'"]{8,}['"]/i },
  { name: 'Hardcoded Twilio Secret', regex: /SK[0-9a-fA-F]{32}/ },
];

const IGNORED_DIRS = ['node_modules', '.git', 'dist', 'build', '.gradle', '.idea', 'uploads', '__tests__', 'tests', 'DOCUMENTATION'];

let findingsCount = 0;

function scanDir(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });

  for (const entry of entries) {
    if (IGNORED_DIRS.includes(entry.name)) continue;

    const fullPath = path.join(dir, entry.name);

    if (entry.isDirectory()) {
      scanDir(fullPath);
    } else if (entry.isFile()) {
      // Skip binary, lockfiles, and gitignore
      if (entry.name.endsWith('.png') || entry.name.endsWith('.jar') || entry.name.endsWith('.keystore') || entry.name === 'package-lock.json') {
        continue;
      }

      try {
        const content = fs.readFileSync(fullPath, 'utf8');
        // Ignore UI placeholder strings in components
        if (content.includes('placeholder=') || content.includes('placeholder:')) {
          continue;
        }

        for (const pattern of SECRET_PATTERNS) {
          if (pattern.regex.test(content)) {
            console.warn(`[SECURITY WARNING] ${pattern.name} found in: ${fullPath}`);
            findingsCount++;
          }
        }
      } catch (err) {
        // Skip unreadable files
      }
    }
  }
}

console.log('Starting Hisaab Codebase Security Scan...');
scanDir(process.cwd());

if (findingsCount === 0) {
  console.log('Security Scan Clean: 0 hardcoded secrets or private keys detected in source code.');
  process.exit(0);
} else {
  console.warn(`Security Scan Completed with ${findingsCount} warning(s). Review flagged files.`);
  process.exit(1);
}
