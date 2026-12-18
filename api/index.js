import { createApp } from './app/app.js';
import config from './app/config/index.js';
import { AppSetup } from './app/setup.js';

const appSetup = new AppSetup();

let services;
try {
	services = appSetup.initialize();
} catch {
	// O AppSetup já registra o motivo
	process.exit(1);
}

const app = createApp({
	services,
	security: config.security,
	sendTestMessage: (phoneNumber, message) =>
		appSetup.sendTestMessage(phoneNumber, message),
});

// Na Vercel o app exportado é chamado direto; localmente subimos o servidor
if (!process.env.VERCEL) {
	const { port } = config.server;
	app.listen(port, () => {
		console.log(`🚀 Server is running on http://localhost:${port}`);
	});
}

// Export para Vercel (serverless functions)
export default app;
