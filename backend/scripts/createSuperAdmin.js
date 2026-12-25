/**
 * One-time secure setup script for creating the first SUPER_ADMIN account.
 *
 * Usage (from backend/):
 *   npm run setup:super-admin
 *
 * Credentials are read from environment variables:
 *   SUPER_ADMIN_NAME, SUPER_ADMIN_EMAIL, SUPER_ADMIN_PASSWORD
 * OR entered interactively in your terminal (password input is hidden).
 *
 * Security guarantees:
 * - Never hardcodes credentials.
 * - Never logs passwords or secrets.
 * - Refuses to create a duplicate SUPER_ADMIN account.
 */
const path = require('path');
const readline = require('readline');
const dotenv = require('dotenv');
const mongoose = require('mongoose');

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const connectDB = require('../src/config/database');
const User = require('../src/models/User');
const { ROLES } = require('../src/constants/roles');
const { isValidEmail, validatePasswordStrength } = require('../src/utils/validators');

function createPromptInterface() {
  return readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    terminal: Boolean(process.stdin.isTTY),
  });
}

function askQuestion(rl, promptText) {
  return new Promise((resolve) => {
    rl.question(promptText, (answer) => resolve(answer.trim()));
  });
}

function askHiddenPassword(promptText) {
  return new Promise((resolve) => {
    const stdin = process.stdin;
    const stdout = process.stdout;

    if (!stdin.isTTY) {
      const rl = createPromptInterface();
      rl.question(promptText, (answer) => {
        rl.close();
        resolve(answer);
      });
      return;
    }

    stdout.write(promptText);
    let value = '';
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');

    const onData = (char) => {
      if (char === '\r' || char === '\n' || char === '\u0004') {
        stdin.setRawMode(false);
        stdin.pause();
        stdin.removeListener('data', onData);
        stdout.write('\n');
        resolve(value);
      } else if (char === '\u0003') {
        stdin.setRawMode(false);
        stdout.write('\nCancelled.\n');
        process.exit(1);
      } else if (char === '\u0008' || char === '\u007f') {
        if (value.length > 0) {
          value = value.slice(0, -1);
          stdout.write('\b \b');
        }
      } else {
        value += char;
        stdout.write('*');
      }
    };

    stdin.on('data', onData);
  });
}

async function getInitialCredentials() {
  let fullName = (process.env.SUPER_ADMIN_NAME || '').trim();
  let email = (process.env.SUPER_ADMIN_EMAIL || '').trim().toLowerCase();
  let password = process.env.SUPER_ADMIN_PASSWORD || '';

  if (fullName && email && password) {
    return { fullName, email, password };
  }

  const rl = createPromptInterface();
  try {
    if (!fullName) {
      fullName = await askQuestion(rl, 'Super Admin full name: ');
    }
    if (!email) {
      email = (await askQuestion(rl, 'Super Admin email: ')).toLowerCase();
    }
  } finally {
    rl.close();
  }

  if (!password) {
    password = await askHiddenPassword('Super Admin password (hidden): ');
  }

  return { fullName, email, password };
}

async function main() {
  try {
    await connectDB();

    const existingSuperAdmin = await User.findOne({ role: ROLES.SUPER_ADMIN }).select('_id');
    if (existingSuperAdmin) {
      console.log('Setup skipped: a SUPER_ADMIN account already exists.');
      return;
    }

    const { fullName, email, password } = await getInitialCredentials();

    if (!fullName || fullName.length < 2) {
      throw new Error('Full name must be at least 2 characters long.');
    }

    if (!isValidEmail(email)) {
      throw new Error('Please provide a valid email address.');
    }

    const passwordError = validatePasswordStrength(password);
    if (passwordError) {
      throw new Error(passwordError);
    }

    const existingEmail = await User.findOne({ email }).select('_id');
    if (existingEmail) {
      throw new Error('An account with this email already exists.');
    }

    await User.create({
      fullName,
      email,
      password,
      role: ROLES.SUPER_ADMIN,
      schoolId: null,
      isActive: true,
      isEmailVerified: true,
    });

    console.log('SUCCESS: Initial SUPER_ADMIN account created securely.');
    console.log('Tip: If you used temporary environment variables, clear them from your shell now.');
  } catch (err) {
    console.error('Setup failed:', err.message);
    process.exitCode = 1;
  } finally {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.connection.close();
    }
  }
}

main();
