const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const webauthnController = require('../controllers/webauthnController');
const { authenticate, requireRole } = require('../middleware/auth');
const { validate } = require('../middleware/errorHandler');
const { loginValidator, registerValidator, updateUserValidator } = require('../validators');
const rateLimit = require('../middleware/rateLimit');
const loginRateLimit = rateLimit({ windowMs: 15 * 60 * 1000, max: 20, key: (req) => `${req.ip}:${String(req.body?.username || '').toLowerCase()}` });
const biometricRateLimit = rateLimit({ windowMs: 15 * 60 * 1000, max: 20, key: (req) => `${req.ip}:${String(req.body?.username || '').toLowerCase()}` });

// Public
router.post('/login', loginRateLimit, loginValidator, validate, authController.login);
router.post('/webauthn/authentication-options', biometricRateLimit, webauthnController.authenticationOptions);
router.post('/webauthn/authentication-verify', biometricRateLimit, webauthnController.verifyAuthentication);

// Protected
router.get('/me', authenticate, authController.getMe);
router.post('/webauthn/registration-options', authenticate, webauthnController.registrationOptions);
router.post('/webauthn/registration-verify', authenticate, webauthnController.verifyRegistration);

// Admin-only user management
router.get('/users', authenticate, requireRole('ADMIN'), authController.getUsers);
router.post('/users', authenticate, requireRole('ADMIN'), registerValidator, validate, authController.createUser);
router.put('/users/:id', authenticate, requireRole('ADMIN'), updateUserValidator, validate, authController.updateUser);
router.get('/devices', authenticate, requireRole('ADMIN'), authController.getDevices);
router.put('/devices/:id', authenticate, requireRole('ADMIN'), authController.updateDevice);
router.delete('/devices/:id', authenticate, requireRole('ADMIN'), authController.rejectDevice);

module.exports = router;
