import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, beforeEach, test } from 'node:test';
import { createApp } from '../api/app/app.js';
import { ChatProClient } from '../api/app/clients/chatpro.client.js';
import { ChatProWhatsAppProvider } from '../api/app/providers/whatsapp.provider.js';
import { WhatsNotificationService } from '../api/app/services/notification.service.js';
import { OrderService } from '../api/app/services/order.service.js';
import { ProductService } from '../api/app/services/product.service.js';
import { WebhookController } from '../api/app/webhook.controller.js';

const ADMIN = 'admin-de-teste';
const SECRET = 'segredo-de-teste';
const API_KEY = 'TOKEN-CHATPRO-FALSO';

let chatPro;
let chatProUrl;
let sent;
let chatProStatus;
let chatProDelay;
let qr;
let order;
let logs;
const servers = [];
const originals = { error: console.error, warn: console.warn };

const listen = (handler) =>
	new Promise((resolve) => {
		const server = createServer(handler).listen(0, '127.0.0.1', () => {
			servers.push(server);
			resolve(`http://127.0.0.1:${server.address().port}`);
		});
	});

const start = (security = { adminToken: ADMIN, webhookSecret: SECRET }) => {
	const client = new ChatProClient(`${chatProUrl}/`, 'instancia', API_KEY);
	const notification = new WhatsNotificationService(
		new ChatProWhatsAppProvider(client),
	);
	const orders = new OrderService(
		notification,
		new ProductService({ getOrder: async () => order }),
	);
	return listen(
		createApp({
			services: {
				chatProClient: client,
				webhookController: new WebhookController(orders),
			},
			security,
			sendTestMessage: (to, message) =>
				notification.sendWhatsAppNotification(to, message ?? 'teste'),
		}),
	);
};

const post = (url, body, headers = {}) =>
	fetch(url, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json', ...headers },
		body: typeof body === 'string' ? body : JSON.stringify(body),
	});

const payload = (over = {}) => ({
	orderId: 125134,
	status: { label: 'PAGO' },
	customer: {
		name: 'Cliente Teste',
		phone: [{ ddd: '21', number: '98888-7777' }],
	},
	...over,
});

const hook = (base) => `${base}/webhook/order-update?token=${SECRET}`;

before(async () => {
	chatProUrl = await listen((req, res) => {
		let body = '';
		req.on('data', (chunk) => {
			body += chunk;
		});
		req.on('end', () => {
			chatPro.push(req.url);
			if (req.url.endsWith('send_message')) sent.push(JSON.parse(body));
			setTimeout(() => {
				res.writeHead(chatProStatus, { 'Content-Type': 'application/json' });
				res.end(JSON.stringify({ ok: true, qr }));
			}, chatProDelay);
		});
	});
});

beforeEach(() => {
	chatPro = [];
	sent = [];
	logs = [];
	chatProStatus = 200;
	chatProDelay = 0;
	qr = 'data:image/png;base64,AAAA';
	order = {
		order: {
			statusDescription: 'PAGO',
			products: [{ name: 'Mesa' }],
			customer: {
				name: 'Cliente Teste',
				phones: {
					primary: { ddd: 21, number: '988887777' },
					cellphone: { ddd: 0, number: '' },
				},
			},
		},
	};
	for (const level of ['error', 'warn']) {
		console[level] = (...args) => logs.push(args.map(String).join(' '));
	}
});

after(() => {
	Object.assign(console, originals);
	for (const server of servers) {
		server.closeAllConnections();
		server.close();
	}
});

const adminRoutes = [
	['GET', '/chatpro/status'],
	['GET', '/chatpro/qrcode'],
	['GET', '/chatpro/qrcode/display'],
	['GET', '/webhook/cache-stats'],
	['POST', '/test-message'],
];

test('rotas administrativas exigem o token e não chamam o ChatPro', async () => {
	const base = await start();
	for (const [method, path] of adminRoutes) {
		for (const headers of [{}, { Authorization: 'Bearer errado' }]) {
			const res = await fetch(base + path, { method, headers });
			assert.equal(res.status, 401, path);
		}
	}
	assert.deepEqual(chatPro, []);
});

test('sem ADMIN_TOKEN as rotas administrativas ficam fechadas', async () => {
	const base = await start({});
	for (const [method, path] of adminRoutes) {
		const res = await fetch(base + path, { method });
		assert.equal(res.status, 503, path);
	}
	assert.deepEqual(chatPro, []);
});

test('token de admin funciona por Bearer e por Basic', async () => {
	const base = await start();
	const basic = Buffer.from(`admin:${ADMIN}`).toString('base64');
	for (const Authorization of [`Bearer ${ADMIN}`, `Basic ${basic}`]) {
		const res = await fetch(`${base}/chatpro/qrcode/display`, {
			headers: { Authorization },
		});
		assert.equal(res.status, 200);
		assert.match(await res.text(), /base64,AAAA/);
	}
	const res = await post(
		`${base}/test-message`,
		{ phoneNumber: '5521988887777' },
		{ Authorization: `Bearer ${ADMIN}` },
	);
	assert.equal(res.status, 200);
	assert.equal(sent.length, 1);
});

test('QR code com HTML não entra na página', async () => {
	qr = '"><script>alert(1)</script>';
	const base = await start();
	const res = await fetch(`${base}/chatpro/qrcode/display`, {
		headers: { Authorization: `Bearer ${ADMIN}` },
	});
	assert.equal(res.status, 400);
});

test('webhook exige o segredo quando configurado', async () => {
	const base = await start();
	const url = `${base}/webhook/order-update`;
	assert.equal((await post(url, payload())).status, 401);
	assert.equal((await post(`${url}?token=errado`, payload())).status, 401);
	assert.equal((await post(`${url}?token=a&token=b`, payload())).status, 401);
	assert.equal(sent.length, 0);
	assert.equal((await post(hook(base), payload())).status, 200);
	assert.equal(sent.length, 1);
});

test('sem WEBHOOK_SECRET o webhook atual continua funcionando', async () => {
	const base = await start({});
	const res = await post(`${base}/webhook/order-update`, payload());
	assert.equal(res.status, 200);
	assert.equal(sent[0].number, '5521988887777');
});

test('webhook forjado não escolhe destinatário, nome nem texto do status', async () => {
	const base = await start();
	await post(
		hook(base),
		payload({
			status: { label: 'GOLPE http://mal.example' },
			customer: { name: 'GOLPE', phone: [{ ddd: '11', number: '900000000' }] },
		}),
	);
	assert.equal(sent.length, 1);
	assert.equal(sent[0].number, '5521988887777');
	assert.doesNotMatch(sent[0].message, /GOLPE|mal\.example/);
});

test('pedido sem telefone válido na loja não envia', async () => {
	order.order.customer.phones = { primary: { ddd: 0, number: '' } };
	const base = await start();
	const res = await post(hook(base), payload());
	assert.equal((await res.json()).skippedReason, 'no_valid_phone');
	assert.equal(sent.length, 0);
});

test('orderId fora do formato é recusado', async () => {
	const base = await start();
	for (const orderId of ['../customer/1', '1?x=1', { a: 1 }]) {
		assert.equal((await post(hook(base), payload({ orderId }))).status, 400);
	}
});

test('JSON inválido responde 400 sem stack', async () => {
	const base = await start();
	const res = await post(hook(base), '{ruim');
	assert.equal(res.status, 400);
	assert.deepEqual(await res.json(), { error: 'Bad request' });
});

test('falha do ChatPro não grava token nem dados do cliente no log', async () => {
	chatProStatus = 404;
	const base = await start();
	assert.equal((await post(hook(base), payload())).status, 500);
	const output = logs.join('\n');
	assert.match(output, /"status":404/);
	assert.doesNotMatch(output, /TOKEN-CHATPRO-FALSO|988887777|Cliente|Mesa/);
});

test('webhook repetido em paralelo envia uma vez; falha permite nova tentativa', async () => {
	chatProDelay = 100;
	const base = await start();
	await Promise.all([post(hook(base), payload()), post(hook(base), payload())]);
	assert.equal(sent.length, 1);

	const other = await start();
	chatProStatus = 500;
	assert.equal((await post(hook(other), payload())).status, 500);
	chatProStatus = 200;
	assert.equal((await post(hook(other), payload())).status, 200);
	assert.equal(sent.length, 3);
});

test('dois pedidos do mesmo cliente geram dois avisos', async () => {
	const base = await start();
	const status = { label: 'PEDIDO RETIRADO' };
	await post(hook(base), payload({ status }));
	await post(hook(base), payload({ status, orderId: 125135 }));
	assert.equal(sent.length, 2);
});
