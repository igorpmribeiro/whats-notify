import dotenv from 'dotenv';

dotenv.config();

const withTrailingSlash = (url) => (url.endsWith('/') ? url : `${url}/`);

const config = {
	server: {
		port: process.env.PORT || 3000,
	},
	security: {
		adminToken: process.env.ADMIN_TOKEN,
		webhookSecret: process.env.WEBHOOK_SECRET,
	},
	chatPro: {
		baseUrl: withTrailingSlash(
			process.env.CHATPRO_API_URL || 'https://v5.chatpro.com.br/',
		),
		instanceId: process.env.CHATPRO_INSTANCEID,
		apiKey: process.env.CHATPRO_TOKEN,
	},
	customerApi: {
		baseUrl: withTrailingSlash(
			process.env.CUSTOMER_API_BASE_URL || 'https://www.rufer.com.br/ws/v1/',
		),
		apiKey: process.env.CUSTOMER_API_KEY,
		storeId: process.env.CUSTOMER_STORE_ID,
	},
	supabase: {
		url: process.env.SUPABASE_URL,
		serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
	},
};

export default config;
