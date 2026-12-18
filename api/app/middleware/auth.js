import { createHash, timingSafeEqual } from 'node:crypto';

const digest = (value) => createHash('sha256').update(value).digest();

const safeEqual = (received, expected) =>
	typeof received === 'string' &&
	received.length > 0 &&
	timingSafeEqual(digest(received), digest(expected));

// Aceita "Bearer <token>" (scripts) ou Basic com o token na senha (navegador).
const readAdminToken = (header = '') => {
	const [scheme, value = ''] = header.split(' ');
	if (/^bearer$/i.test(scheme)) return value;
	if (/^basic$/i.test(scheme)) {
		const decoded = Buffer.from(value, 'base64').toString('utf8');
		return decoded.slice(decoded.indexOf(':') + 1);
	}
	return '';
};

// Fail-closed: sem ADMIN_TOKEN configurado, as rotas administrativas não abrem.
const requireAdmin = (adminToken) => (req, res, next) => {
	res.set('Cache-Control', 'no-store');

	if (!adminToken) {
		return res.status(503).json({ error: 'Admin access not configured' });
	}
	if (!safeEqual(readAdminToken(req.get('authorization')), adminToken)) {
		res.set('WWW-Authenticate', 'Basic realm="whats-notify"');
		return res.status(401).json({ error: 'Unauthorized' });
	}
	return next();
};

// A iSET não assina o webhook: o segredo vai na URL cadastrada (?token=...).
// Sem WEBHOOK_SECRET o webhook segue aberto, para o deploy não parar o envio
// antes de a URL ser atualizada na loja.
const requireWebhookSecret = (secret) => {
	if (!secret) {
		console.warn('⚠️ WEBHOOK_SECRET not set: webhook is not authenticated');
	}

	return (req, res, next) => {
		if (!secret) return next();

		const received = req.get('x-webhook-token') || req.query.token;
		if (!safeEqual(received, secret)) {
			return res.status(401).json({ error: 'Unauthorized' });
		}
		return next();
	};
};

export { requireAdmin, requireWebhookSecret };
