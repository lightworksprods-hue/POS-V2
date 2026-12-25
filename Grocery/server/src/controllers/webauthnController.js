const jwt = require('jsonwebtoken');
const prisma = require('../config/db');
const {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} = require('@simplewebauthn/server');

const JWT_SECRET = process.env.JWT_SECRET || (process.env.NODE_ENV === 'production' ? null : 'development-only-pos-secret');
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '12h';
const CHALLENGE_TTL_MS = 5 * 60 * 1000;

function relyingParty(req) {
  // WebAuthn is tied to the page's origin, not the API server's hostname.
  // When the frontend and backend are deployed on different domains, using
  // req.hostname (or a stale WEBAUTHN_RP_ID) makes the browser reject the
  // ceremony before it can access the device fingerprint sensor.
  const requestOrigin = req.headers.origin || `${req.protocol}://${req.get('host')}`;
  let requestHostname;
  try {
    requestHostname = new URL(requestOrigin).hostname;
  } catch {
    requestHostname = req.hostname;
  }

  const configuredOrigin = process.env.WEBAUTHN_ORIGIN?.trim();
  const origin = configuredOrigin && configuredOrigin === requestOrigin
    ? configuredOrigin
    : requestOrigin;
  const configuredRpId = process.env.WEBAUTHN_RP_ID?.trim();
  const configuredRpIdMatchesOrigin = configuredRpId && (
    requestHostname === configuredRpId || requestHostname.endsWith(`.${configuredRpId}`)
  );

  return {
    id: configuredRpIdMatchesOrigin ? configuredRpId : requestHostname,
    origin,
  };
}

async function saveChallenge(userId, type, challenge) {
  await prisma.webAuthnChallenge.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  await prisma.webAuthnChallenge.create({
    data: { challenge, userId, type, expiresAt: new Date(Date.now() + CHALLENGE_TTL_MS) },
  });
}

async function consumeChallenge(userId, type, challenge) {
  const stored = await prisma.webAuthnChallenge.findFirst({ where: { challenge, userId, type } });
  if (!stored || stored.expiresAt < new Date()) return false;
  await prisma.webAuthnChallenge.delete({ where: { challenge } });
  return true;
}

function publicUser(user) {
  return { id: user.id, username: user.username, fullName: user.fullName, email: user.email, role: user.role };
}

async function getAuthorizedDevice(user, deviceId) {
  if (!deviceId || typeof deviceId !== 'string' || deviceId.trim().length < 16) return null;
  const device = await prisma.authorizedDevice.findUnique({ where: { deviceKey: deviceId.trim() } });
  if (!device || (user.role === 'CASHIER' && !device.isAuthorized)) return null;
  await prisma.authorizedDevice.update({ where: { id: device.id }, data: { lastSeenAt: new Date() } });
  return device;
}

exports.registrationOptions = async (req, res, next) => {
  try {
    const { id, username, fullName } = req.user;
    const rp = relyingParty(req);
    const existing = await prisma.webAuthnCredential.findMany({ where: { userId: id }, select: { credentialId: true, transports: true } });
    const options = await generateRegistrationOptions({
      rpName: process.env.WEBAUTHN_RP_NAME || 'JAT Marketing POS',
      rpID: rp.id,
      userID: Buffer.from(id),
      userName: username,
      userDisplayName: fullName,
      attestationType: 'none',
      excludeCredentials: existing.map((credential) => ({
        id: credential.credentialId,
        transports: credential.transports ? JSON.parse(credential.transports) : undefined,
      })),
      authenticatorSelection: { residentKey: 'preferred', userVerification: 'required' },
    });
    await saveChallenge(id, 'registration', options.challenge);
    res.json({ success: true, data: options });
  } catch (error) {
    next(error);
  }
};

exports.verifyRegistration = async (req, res, next) => {
  try {
    const rp = relyingParty(req);
    const { response } = req.body;
    const expectedChallenge = req.body.challenge;
    if (!response || !expectedChallenge || !(await consumeChallenge(req.user.id, 'registration', expectedChallenge))) {
      return res.status(400).json({ success: false, message: 'Fingerprint enrollment expired. Please try again.' });
    }
    const verification = await verifyRegistrationResponse({
      response,
      expectedChallenge,
      expectedOrigin: rp.origin,
      expectedRPID: rp.id,
      requireUserVerification: true,
    });
    if (!verification.verified || !verification.registrationInfo) {
      return res.status(400).json({ success: false, message: 'Fingerprint enrollment was not verified.' });
    }
    const { credential, credentialDeviceType, credentialBackedUp } = verification.registrationInfo;
    await prisma.webAuthnCredential.create({
      data: {
        userId: req.user.id,
        credentialId: credential.id,
        publicKey: Buffer.from(credential.publicKey),
        counter: BigInt(credential.counter),
        transports: JSON.stringify(response.response?.transports || []),
      },
    });
    res.json({ success: true, message: 'Fingerprint login enabled.', data: { credentialDeviceType, credentialBackedUp } });
  } catch (error) {
    next(error);
  }
};

exports.authenticationOptions = async (req, res, next) => {
  try {
    const { username } = req.body;
    const user = await prisma.user.findUnique({ where: { username } });
    if (!user || !user.isActive) return res.status(401).json({ success: false, message: 'Invalid username or account is deactivated.' });
    const credentials = await prisma.webAuthnCredential.findMany({ where: { userId: user.id } });
    if (!credentials.length) return res.status(404).json({ success: false, code: 'BIOMETRIC_NOT_ENROLLED', message: 'Fingerprint login has not been enabled for this account.' });
    const options = await generateAuthenticationOptions({
      rpID: relyingParty(req).id,
      allowCredentials: credentials.map((credential) => ({
        id: credential.credentialId,
        transports: credential.transports ? JSON.parse(credential.transports) : undefined,
      })),
      userVerification: 'required',
    });
    await saveChallenge(user.id, 'authentication', options.challenge);
    res.json({ success: true, data: options });
  } catch (error) {
    next(error);
  }
};

exports.verifyAuthentication = async (req, res, next) => {
  try {
    if (!JWT_SECRET) return res.status(500).json({ success: false, message: 'Server authentication is not configured.' });
    const { username, deviceId, response, challenge } = req.body;
    const user = await prisma.user.findUnique({ where: { username } });
    const device = user && await getAuthorizedDevice(user, deviceId);
    if (!user || !user.isActive || !device) return res.status(401).json({ success: false, message: 'Fingerprint login is not authorized for this device.' });
    if (!(await consumeChallenge(user.id, 'authentication', challenge))) return res.status(400).json({ success: false, message: 'Fingerprint login expired. Please try again.' });
    const credential = await prisma.webAuthnCredential.findUnique({ where: { credentialId: response?.id } });
    if (!credential || credential.userId !== user.id) return res.status(401).json({ success: false, message: 'Fingerprint is not registered for this account.' });
    const verification = await verifyAuthenticationResponse({
      response,
      expectedChallenge: challenge,
      expectedOrigin: relyingParty(req).origin,
      expectedRPID: relyingParty(req).id,
      credential: {
        id: credential.credentialId,
        publicKey: new Uint8Array(credential.publicKey),
        counter: Number(credential.counter),
        transports: credential.transports ? JSON.parse(credential.transports) : undefined,
      },
      requireUserVerification: true,
    });
    if (!verification.verified) return res.status(401).json({ success: false, message: 'Fingerprint verification failed.' });
    await prisma.webAuthnCredential.update({ where: { id: credential.id }, data: { counter: BigInt(verification.authenticationInfo.newCounter), lastUsedAt: new Date() } });
    const token = jwt.sign({ userId: user.id, username: user.username, role: user.role, deviceId: device.deviceKey }, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
    res.json({ success: true, message: 'Fingerprint login successful.', data: { token, user: publicUser(user) } });
  } catch (error) {
    next(error);
  }
};
