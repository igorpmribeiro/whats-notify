import express from 'express';
import { createChatProRouter } from './chatpro.router.js';
import { requireAdmin } from './middleware/auth.js';
import { createWebhookRouter } from './webhook.router.js';

const createApp = ({ services, security, sendTestMessage }) => {
	const app = express();
	app.disable('x-powered-by');
	app.use((req, res, next) => {
		res.set({
			'X-Content-Type-Options': 'nosniff',
			'X-Frame-Options': 'DENY',
			'Referrer-Policy': 'no-referrer',
		});
		next();
	});

	app.use(express.json());

	app.use(
		'/webhook',
		createWebhookRouter(services.webhookController, security),
	);
	app.use('/chatpro', createChatProRouter(services.chatProClient, security));

	app.get('/', (req, res) => {
		res.json({ message: 'WhatsApp Notify API is running!' });
	});

	// Rota para enviar mensagem de teste
	app.post(
		'/test-message',
		requireAdmin(security.adminToken),
		async (req, res) => {
			try {
				const { phoneNumber, message } = req.body || {};

				if (
					typeof phoneNumber !== 'string' ||
					!phoneNumber ||
					(message !== undefined && typeof message !== 'string')
				) {
					return res
						.status(400)
						.json({ error: 'phoneNumber and message must be strings' });
				}

				const result = await sendTestMessage(phoneNumber, message);

				const response = {
					success: true,
					message: 'Test message processed',
					phoneNumber,
					sent: !result?.skipped,
				};

				if (result?.skipped) {
					response.skippedReason = result.reason;
				}

				return res.json(response);
			} catch {
				// A causa já foi registrada pelo cliente do ChatPro
				return res.status(500).json({ error: 'Failed to send test message' });
			}
		},
	);

	// JSON inválido, body grande demais etc.: resposta curta, sem stack
	app.use((error, req, res, next) => {
		if (res.headersSent) return next(error);
		const status =
			error.status >= 400 && error.status < 500 ? error.status : 500;
		console.error(`❌ Request error (${status}):`, error.type || error.name);
		return res
			.status(status)
			.json({
				error: status === 500 ? 'Internal server error' : 'Bad request',
			});
	});

	return app;
};

export { createApp };
